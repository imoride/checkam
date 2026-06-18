'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

// --- Stub the engine's DB-touching deps BEFORE requiring it ---
let stubHits = []
require('module')._cache[require.resolve('../../services/matching/earliest-poster')] = {
  exports: {
    collectPropertyHits: async () => stubHits,
    rankEarliest: (hits) => ({ earliest: hits[0] || null, perAgent: {} })
  }
}
require('module')._cache[require.resolve('../../services/matching/upsert-listing')] = {
  exports: { upsertAgentAndListing: async () => ({ agent_id: 'new-agent', listing_id: 'new-listing' }) }
}
let agentRows = {} // agent_id -> { primary_handle, status }
require('module')._cache[require.resolve('../../config/supabase')] = {
  exports: {
    from: () => ({
      upsert: async () => ({ error: null }),
      select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => ({ data: agentRows[id] || null, error: null }) }) })
    })
  }
}

const { orchestrate, mediaAttribution, mediaFingerprints, scoreOf } = require('../../services/matching/verification-engine')

const FAKE = '+2349030216602'   // the number the user typed
const REAL = '+2348066678410'   // the number actually on the listing

test('scoreOf ranks strong signals', () => {
  assert.equal(scoreOf({ signal: 'url_exact' }), 100)
  assert.equal(scoreOf({ signal: 'image_fingerprint', evidence: { distance: 0 } }), 100)
})

test('mediaFingerprints NEVER reads the submitted phone', () => {
  const trap = { image_fingerprint: { value: [{ phash: '1' }] } }
  Object.defineProperty(trap, 'phone', { get() { throw new Error('Layer 2 read the phone!') } })
  const fp = mediaFingerprints(trap, 'https://x/y')
  assert.ok(!('phone' in fp))
})

test('VERIFIED — submitted phone IS a number on the listing', async () => {
  stubHits = []
  const r = await orchestrate({ phone: REAL, signals: {}, listingPhones: [REAL], ownerHandle: 'ninobrownconsultant' })
  assert.equal(r.verdict, 'VERIFIED')
})

test('MISMATCH — listing has a number, but NOT the one submitted (the bug)', async () => {
  stubHits = []
  const r = await orchestrate({ phone: FAKE, signals: {}, listingPhones: [REAL], ownerHandle: 'ninobrownconsultant' })
  assert.equal(r.verdict, 'MISMATCH')
  assert.deepEqual(r.listingPhones, [REAL])
})

test('UNVERIFIED — no number could be read from the listing', async () => {
  stubHits = []
  const r = await orchestrate({ phone: FAKE, signals: {}, listingPhones: [] })
  assert.equal(r.verdict, 'UNVERIFIED')
})

test('STOLEN_LISTING — media belongs to a different REAL (identified) agent', async () => {
  agentRows = { 'agent-X': { primary_handle: 'precious_homes', status: 'verified' } }
  stubHits = [{ agent_id: 'agent-X', signal: 'image_fingerprint', evidence: { distance: 1 }, observed_at: '2026-06-01' }]
  const r = await orchestrate({ phone: FAKE, signals: {}, listingPhones: [] })
  assert.equal(r.verdict, 'STOLEN_LISTING')
  assert.equal(r.ownerAgentId, 'agent-X')
})

// THE PRODUCTION DISASTER: a match against the bot's OWN unverified self-
// registration (__phone:) must NEVER become a paid "stolen owner". It must
// downgrade to UNVERIFIED — never paywall your own fake number back to you.
test('GHOST owner — synthetic __phone self-registration never triggers STOLEN', async () => {
  agentRows = { ghost: { primary_handle: '__phone:+2349030216602', status: 'unverified' } }
  stubHits = [{ agent_id: 'ghost', signal: 'image_fingerprint', evidence: { distance: 1 }, observed_at: '2026-06-01' }]
  const r = await orchestrate({ phone: FAKE, signals: {}, listingPhones: [] })
  assert.equal(r.verdict, 'UNVERIFIED')   // NOT stolen, NOT paywalled
  assert.notEqual(r.verdict, 'STOLEN_LISTING')
})
