'use strict'

// Non-voice audio fingerprint (ambient music, jingles, backing track).
// Primary: Chromaprint (fpcalc) — produces a perceptual hash that survives
// re-encodes and matches the same track across stitched/edited videos.
// Fallback: structural SHA-256 sampling (only collides on near-identical files).

const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFile } = require('child_process')
const { promisify } = require('util')
const logger = require('../../utils/logger')

const execFileP = promisify(execFile)

let fpcalcAvailableCache = null

async function fpcalcAvailable() {
  if (fpcalcAvailableCache !== null) return fpcalcAvailableCache
  try {
    await execFileP('fpcalc', ['-version'], { timeout: 5000 })
    fpcalcAvailableCache = true
  } catch {
    fpcalcAvailableCache = false
  }
  return fpcalcAvailableCache
}

async function chromaprint(audioBytes) {
  const tmpFile = path.join(os.tmpdir(), `checkam-audio-${Date.now()}-${Math.random().toString(36).slice(2)}.ogg`)
  try {
    fs.writeFileSync(tmpFile, audioBytes)
    // -length 30: fingerprint the first 30 seconds (matches Chromaprint default).
    // -raw: emit raw 32-bit integers for storage in DB.
    const { stdout } = await execFileP('fpcalc', ['-length', '30', '-raw', tmpFile], { timeout: 30000 })
    const dur = stdout.match(/DURATION=(\d+(?:\.\d+)?)/)?.[1]
    const fp  = stdout.match(/FINGERPRINT=(.+)/)?.[1]?.trim()
    if (!fp) return null
    return {
      fingerprint: fp,
      // First 8 ints are the most discriminative — use them as a quick-lookup key.
      lookup_key: fp.split(',').slice(0, 8).join(','),
      duration_seconds: dur ? Number(dur) : null,
      algorithm: 'chromaprint'
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'fpcalc failed')
    return null
  } finally {
    try { fs.unlinkSync(tmpFile) } catch { /* best effort */ }
  }
}

function structuralHash(audioBytes, durationSeconds) {
  const samples = []
  const step = Math.floor(audioBytes.length / 32) || 1
  for (let i = 0; i < 32; i++) samples.push(audioBytes[i * step] || 0)
  const hash = crypto.createHash('sha256').update(Buffer.from(samples)).digest('hex')
  return {
    fingerprint: hash,
    lookup_key: hash.slice(0, 16),
    duration_seconds: durationSeconds || null,
    algorithm: 'structural_sha256'
  }
}

async function compute({ audioBytes, durationSeconds } = {}) {
  if (!audioBytes || !Buffer.isBuffer(audioBytes) || audioBytes.length < 1024) {
    return { signal_type: 'audio_fingerprint', value: null, confidence: 0 }
  }

  let value = null
  let confidence = 40

  if (await fpcalcAvailable()) {
    value = await chromaprint(audioBytes)
    if (value) confidence = 85
  }
  if (!value) value = structuralHash(audioBytes, durationSeconds)

  return {
    signal_type: 'audio_fingerprint',
    value: {
      ...value,
      duration_bucket: Math.round((value.duration_seconds || durationSeconds || 0) / 5) * 5
    },
    confidence
  }
}

module.exports = { compute, fpcalcAvailable }
