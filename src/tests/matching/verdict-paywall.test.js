'use strict'

// Verdict rendering for the verification engine's three outcomes:
//   VERIFIED        → free, shows the registered owner's phone
//   STOLEN_LISTING  → paid, original owner LOCKED behind the paywall
//   UNVERIFIED      → free, echoes the submitted phone, omits unknowns

const test = require('node:test')
const assert = require('node:assert/strict')

require('module')._cache[require.resolve('../../config/supabase')] = { exports: {} }

const {
  verifiedVerdict, stolenListingVerdict, unverifiedVerdict
} = require('../../services/matching/verdict-generator')

const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString()

test('VERIFIED — free, shows owner phone, no paywall', () => {
  const owner = {
    agent_id: 'a1', primary_handle: 'owerriagent', is_placeholder: false,
    phones: ['+2348168936164'], platforms: ['instagram'], first_seen: sevenDaysAgo
  }
  const v = verifiedVerdict({ owner, submittedPhone: '+2348168936164', submission: { price: 1300000, location: 'Owerri' } })
  assert.equal(v.verdict_type, 'VERIFIED')
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /Verified/)
  assert.match(v.message, /0816-893-6164/)
  assert.match(v.message, /Owerri/)
  assert.doesNotMatch(v.message, /REVEAL/)
})

test('UNVERIFIED — free, echoes the submitted phone, omits unknown fields', () => {
  const v = unverifiedVerdict({ submittedPhone: '+2349030216002', owner: { agent_id: 'x' }, submission: {} })
  assert.equal(v.verdict_type, 'UNVERIFIED')
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /New listing/)
  assert.match(v.message, /0903-021-6002/)        // the SUBMITTED phone, echoed
  assert.doesNotMatch(v.message, /Asking:/)        // omitted, not invented
  assert.doesNotMatch(v.message, /REVEAL/)
})

test('STOLEN_LISTING — paid, real owner LOCKED, shows markup', () => {
  const owner = {
    agent_id: 'a1', primary_handle: '__phone:+2348168936164', is_placeholder: true,
    phones: ['+2348168936164'], first_seen: sevenDaysAgo, first_price: 1300000
  }
  const v = stolenListingVerdict({ owner, submission: { price: 1800000 } })
  assert.equal(v.verdict_type, 'STOLEN_LISTING')
  assert.equal(v.requires_payment, true)
  assert.match(v.message, /stolen listing/i)
  assert.match(v.message, /Name: \[locked\]/)
  assert.match(v.message, /Phone: \[locked\]/)
  assert.match(v.message, /Markup: ₦500,000/)
  assert.match(v.message, /Reply REVEAL/)
  // The owner's real phone must never leak in the free preview.
  assert.doesNotMatch(v.message, /0816-893-6164/)
})
