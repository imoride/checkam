'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

// Controllable supabase stub — phoneLookup reads agent_phones; we feed rows here.
let phoneRows = []
const chain = {
  select() { return this },
  eq() { return this },
  limit() { return Promise.resolve({ data: phoneRows, error: null }) }
}
require('module')._cache[require.resolve('../../config/supabase')] = {
  exports: { from() { return chain } }
}

const {
  phoneLookup, mediaAttribution, mediaFingerprints, scoreOf
} = require('../../services/matching/verification-engine')

test('scoreOf ranks strong signals sensibly', () => {
  assert.equal(scoreOf({ signal: 'url_exact' }), 100)
  assert.equal(scoreOf({ signal: 'audio_fingerprint' }), 90)
  assert.equal(scoreOf({ signal: 'voice', evidence: { similarity: 0.9 } }), 90)
  assert.equal(scoreOf({ signal: 'image_fingerprint', evidence: { distance: 0 } }), 100)
  assert.equal(scoreOf({ signal: 'image_fingerprint', evidence: { distance: 5 } }), 50)
})

test('Layer 2 mediaFingerprints NEVER reads the submitted phone', () => {
  // A trap object that throws if anything reads `.phone`.
  const trap = { image_fingerprint: { value: [{ phash: '1' }] }, effective_text: 'caption' }
  Object.defineProperty(trap, 'phone', {
    get() { throw new Error('Layer 2 read the phone!') }
  })
  const fp = mediaFingerprints(trap, 'https://x/y')
  assert.equal(fp.url, 'https://x/y')
  assert.ok(!('phone' in fp), 'fingerprint set must not carry a phone field')
})

test('mediaAttribution picks the earliest agent and logs every iteration', () => {
  const hits = [
    { agent_id: 'B', signal: 'image_fingerprint', evidence: { distance: 2 }, observed_at: '2026-06-10' },
    { agent_id: 'A', signal: 'url_exact', observed_at: '2026-06-01' }
  ]
  const log = []
  const out = mediaAttribution(hits, log)
  assert.equal(out.agent, 'A')              // earliest observed_at wins
  assert.equal(out.confidence, 100)         // url_exact present
  assert.equal(log.length, 2)
  assert.deepEqual(Object.keys(log[0]).sort(), ['agent_id', 'fp_type', 'layer', 'score'])
})

test('phoneLookup → NOT_FOUND when the phone is unknown', async () => {
  phoneRows = []
  const out = await phoneLookup('+2349030216002', [{ agent_id: 'A' }], [])
  assert.equal(out.verdict, 'NOT_FOUND')
})

test('phoneLookup → VERIFIED when the phone owns matching media', async () => {
  phoneRows = [{ agent_id: 'A' }]
  const out = await phoneLookup('+2348168936164', [{ agent_id: 'A', signal: 'url_exact' }], [])
  assert.equal(out.verdict, 'VERIFIED')
  assert.equal(out.agent, 'A')
})

test('phoneLookup → MISMATCH when the phone is known but media is someone else’s', async () => {
  phoneRows = [{ agent_id: 'A' }]
  const out = await phoneLookup('+2348168936164', [{ agent_id: 'B', signal: 'image_fingerprint' }], [])
  assert.equal(out.verdict, 'MISMATCH')
})
