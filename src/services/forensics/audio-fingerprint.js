'use strict'

// Non-voice audio fingerprint (ambient music, jingles, room tone).
// Phase 2 placeholder: a length-bucketed structural hash that lets us catch
// stitched-together videos sharing the same backing track without paying for
// Chromaprint/AcoustID until volume justifies it.

const crypto = require('crypto')

async function compute({ audioBytes, durationSeconds } = {}) {
  if (!audioBytes || !Buffer.isBuffer(audioBytes) || audioBytes.length < 1024) {
    return { signal_type: 'audio_fingerprint', value: null, confidence: 0 }
  }
  // Sample bytes at evenly-spaced positions to make a 32-byte structural hash.
  const samples = []
  const step = Math.floor(audioBytes.length / 32) || 1
  for (let i = 0; i < 32; i++) samples.push(audioBytes[i * step] || 0)
  const hash = crypto.createHash('sha256').update(Buffer.from(samples)).digest('hex')
  return {
    signal_type: 'audio_fingerprint',
    value: { hash, duration_bucket: Math.round((durationSeconds || 0) / 5) * 5 },
    confidence: 40
  }
}

module.exports = { compute }
