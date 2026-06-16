'use strict'

const logger = require('../../utils/logger')

let sharp
try { sharp = require('sharp') } catch { /* sharp not yet installed — handled in compute */ }

// pHash: 32x32 grayscale → DCT (approx via average-of-block) → 8x8 sign vs median → 64 bits.
// We use the simpler average-hash variant + dHash for collision robustness. Both fit a BIGINT.
async function aHash(buffer) {
  const raw = await sharp(buffer).resize(8, 8, { fit: 'fill' }).grayscale().raw().toBuffer()
  let avg = 0
  for (let i = 0; i < 64; i++) avg += raw[i]
  avg /= 64
  let hash = 0n
  for (let i = 0; i < 64; i++) {
    if (raw[i] > avg) hash |= 1n << BigInt(i)
  }
  return hash
}

async function dHash(buffer) {
  const raw = await sharp(buffer).resize(9, 8, { fit: 'fill' }).grayscale().raw().toBuffer()
  let hash = 0n
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const i = row * 9 + col
      if (raw[i] > raw[i + 1]) hash |= 1n << BigInt(row * 8 + col)
    }
  }
  return hash
}

function bigintToSignedString(n) {
  // Postgres BIGINT is signed int8. Map any 64-bit pattern into that range.
  const mask = (1n << 64n) - 1n
  let v = n & mask
  if (v >= 1n << 63n) v -= 1n << 64n
  return v.toString()
}

async function fingerprint(buffer) {
  if (!sharp) throw new Error('sharp module not installed — run npm install')
  const [p, d] = await Promise.all([aHash(buffer), dHash(buffer)])
  return { phash: bigintToSignedString(p), dhash: bigintToSignedString(d) }
}

async function compute(images = []) {
  const fingerprints = []
  for (const img of images) {
    try {
      // CRITICAL: check raw Buffer FIRST. A Node Buffer also exposes a `.buffer`
      // property (its underlying ArrayBuffer), so `img.buffer || img` would pick
      // the ArrayBuffer for raw Buffers and fail Buffer.isBuffer() — silently
      // skipping every image. The pipeline passes raw Buffers (ffmpeg frames +
      // og:image fetches), so this skipped 100% of images → 0 fingerprints ever.
      let buf
      if (Buffer.isBuffer(img)) buf = img
      else if (img && Buffer.isBuffer(img.buffer)) buf = img.buffer
      else continue
      const meta = await sharp(buf).metadata().catch(() => ({}))
      const { phash, dhash } = await fingerprint(buf)
      fingerprints.push({
        phash, dhash,
        width: meta.width, height: meta.height,
        source_url: (img && img.url) || null
      })
    } catch (err) {
      logger.error({ err: err.message }, 'image fingerprint failed')
    }
  }
  return {
    signal_type: 'image_fingerprint',
    value: fingerprints,
    confidence: fingerprints.length > 0 ? 100 : 0
  }
}

// Pure helpers for unit tests (don't require sharp).
function hammingBigInt(a, b) {
  let x = (BigInt(a) ^ BigInt(b)) & ((1n << 64n) - 1n)
  let bits = 0
  while (x) { bits += Number(x & 1n); x >>= 1n }
  return bits
}

module.exports = { compute, fingerprint, hammingBigInt, bigintToSignedString }
