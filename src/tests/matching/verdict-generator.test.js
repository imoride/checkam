'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

// Stub env BEFORE the verdict generator loads it.
require('module')._cache[require.resolve('../../config/env')] = {
  exports: {
    UNLOCK_PRICE_KOBO: 100000,
    MULTI_CANDIDATE_UNLOCK_PRICE_KOBO: 100000,
    FIND_AREA_UNLOCK_PRICE_KOBO: 50000
  }
}
require('module')._cache[require.resolve('../../config/supabase')] = { exports: {} }

const {
  strongMatchVerdict,
  multiCandidateVerdict,
  weakSignalVerdict,
  noMatchVerdict,
  knownScammerVerdict
} = require('../../services/matching/verdict-generator')

test('strongMatchVerdict requires payment + has CONFIRMED type', () => {
  const v = strongMatchVerdict({
    score: 96,
    agent_name: 'Agent A',
    matching_signals: { phone: 50, image_fingerprint: 40 },
    first_seen: '2026-04-01',
    first_platform: 'facebook',
    original_price: 400000
  }, { price: 450000 })
  assert.equal(v.verdict_type, 'CONFIRMED_MATCH')
  assert.equal(v.requires_payment, true)
  assert.equal(v.confidence, 96)
  assert.match(v.message, /CONFIRMED MATCH/)
})

test('multiCandidateVerdict surfaces top 3 with medals', () => {
  const v = multiCandidateVerdict([
    { score: 80, agent_name: 'A', matching_signals: { phone: 50 }, first_seen: '2026-01-01', original_price: 100000 },
    { score: 70, agent_name: 'B', matching_signals: { image_fingerprint: 40 }, first_seen: '2026-02-01' },
    { score: 60, agent_name: 'C', matching_signals: { voice: 20 }, first_seen: '2026-03-01' }
  ])
  assert.equal(v.verdict_type, 'MULTI_CANDIDATE')
  assert.equal(v.requires_payment, true)
  assert.match(v.message, /🥇/)
  assert.match(v.message, /🥈/)
  assert.match(v.message, /🥉/)
})

test('weakSignalVerdict is free + warns', () => {
  const v = weakSignalVerdict()
  assert.equal(v.verdict_type, 'WEAK_SIGNAL')
  assert.equal(v.requires_payment, false)
})

test('noMatchVerdict returns NEW_LISTING with safety checklist', () => {
  const v = noMatchVerdict()
  assert.equal(v.verdict_type, 'NEW_LISTING')
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /SAFETY CHECKLIST/)
})

test('knownScammerVerdict never requires payment + names EFCC', () => {
  const v = knownScammerVerdict({
    confidence: 0.92,
    total_reports: 5,
    total_losses: 1500000,
    first_reported: '2026-03-15'
  })
  assert.equal(v.verdict_type, 'KNOWN_SCAMMER')
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /EXTREME WARNING/)
  assert.match(v.message, /EFCC/)
})
