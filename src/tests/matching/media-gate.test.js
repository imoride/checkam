'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { integritySignals, gateFailed } = require('../../services/matching/media-gate')

const REEL = 'https://www.instagram.com/reel/DZceRsZgLB-/'

// Scenario A — the exact screenshot bug: Instagram login-walls the server fetch,
// so NO real media comes back. Gate must fail → UNVERIFIED.
test('reel fetch FAILED → gate fails (forces UNVERIFIED)', () => {
  const resolved = { images: [], videoFrames: [], audioBytes: null }
  const signals = { image_fingerprint: { value: [] }, audio_fingerprint: { value: null }, phone: { value: [] }, price: { value: null } }
  const integrity = integritySignals({ resolved, signals })
  assert.equal(integrity.fetch_ok, false)
  assert.equal(integrity.video_pHash_present, false)
  assert.equal(integrity.audio_fp_present, false)
  assert.equal(gateFailed(integrity), true)

  // eslint-disable-next-line no-console
  console.log('AUDIT (fetch failed):', JSON.stringify({ url: REEL, ...integrity, db_hits: 0, verdict: 'UNVERIFIED' }))
})

// Scenario B — the reel downloaded: real frames + audio → gate passes, engine runs.
test('reel fetch OK → gate passes (engine decides)', () => {
  const resolved = { images: [Buffer.from('x')], videoFrames: [Buffer.from('f')], audioBytes: Buffer.alloc(2048) }
  const signals = {
    image_fingerprint: { value: [{ phash: '123' }] },
    audio_fingerprint: { value: { lookup_key: '9,8,7' } },
    phone: { value: ['+2348168936164'] },
    price: { value: { value_naira: 1300000 } }
  }
  const integrity = integritySignals({ resolved, signals })
  assert.equal(integrity.fetch_ok, true)
  assert.equal(integrity.video_pHash_present, true)
  assert.equal(integrity.audio_fp_present, true)
  assert.equal(gateFailed(integrity), false)

  // eslint-disable-next-line no-console
  console.log('AUDIT (fetch ok):', JSON.stringify({ url: REEL, ...integrity, db_hits: 0, verdict: 'UNVERIFIED' }))
})

// A screenshot has an image pHash but no audio — must still pass (not nuked).
test('screenshot (image pHash, no audio) → gate passes', () => {
  const resolved = { images: [Buffer.from('shot')], videoFrames: [], audioBytes: null }
  const signals = { image_fingerprint: { value: [{ phash: 'abc' }] }, audio_fingerprint: { value: null }, phone: { value: [] }, price: { value: null } }
  const integrity = integritySignals({ resolved, signals })
  assert.equal(gateFailed(integrity), false)
})
