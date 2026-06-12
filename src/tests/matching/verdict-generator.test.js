'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

require('module')._cache[require.resolve('../../config/supabase')] = { exports: {} }

const {
  strongMatchVerdict,
  multiAgentVerdict,
  weakSignalVerdict,
  noMatchVerdict,
  knownScammerVerdict,
  revealMessage
} = require('../../services/matching/verdict-generator')

test('strongMatchVerdict: ANALYSIS COMPLETE, masked phone, no % in body, REVEAL CTA', () => {
  const v = strongMatchVerdict({
    score: 96,
    name: 'Chibuzo Rentals Properties',
    phones: ['+2348031234567'],
    platforms: ['facebook', 'tiktok'],
    first_seen: '2026-05-29',
    first_price: 650000,
    matching_signals: { phone: 50, image_fingerprint: 40 }
  }, { price: 950000 })
  assert.equal(v.verdict_type, 'CONFIRMED_MATCH')
  assert.equal(v.requires_payment, true)
  assert.match(v.message, /ANALYSIS COMPLETE/)
  assert.match(v.message, /Chi\*+ R\*+ Properties/)
  assert.match(v.message, /0803-XXX-XX\*7/)
  assert.match(v.message, /Found on: ✅ Facebook   ✅ TikTok/)
  assert.match(v.message, /Reply REVEAL/)
  assert.doesNotMatch(v.message, /\d{1,3}%/)
})

test('strongMatchVerdict: surfaces inflation warning when price > original', () => {
  const v = strongMatchVerdict({
    score: 97, name: 'A', phones: ['+2348031234567'], platforms: ['facebook'],
    first_seen: '2026-05-29', first_price: 650000
  }, { price: 950000 })
  assert.match(v.message, /Price inflated: ₦300,000/)
  assert.match(v.message, /middleman chain/)
})

test('multiAgentVerdict: MOST LIKELY ORIGINAL POSTER + ALSO POSTED BY + no %', () => {
  const v = multiAgentVerdict([
    { score: 78, name: 'Chibuzo Rentals', phones: ['+2348031234567'], platforms: ['facebook'], first_seen: '2026-05-22', first_price: 650000 },
    { score: 65, name: 'Promise People',  phones: ['+2348051234567'], platforms: ['tiktok'],   first_seen: '2026-06-04', first_price: 800000 },
    { score: 52, name: 'Daniel Okeke',    phones: ['+2348071234567'], platforms: ['instagram'],first_seen: '2026-05-10', first_price: 600000 }
  ], { price: 950000 })
  assert.equal(v.verdict_type, 'MULTI_CANDIDATE')
  assert.match(v.message, /MOST LIKELY ORIGINAL POSTER/)
  assert.match(v.message, /ALSO POSTED BY 2 OTHER AGENTS/)
  assert.match(v.message, /Reply REVEAL/)
  assert.doesNotMatch(v.message, /78% likely/)
  assert.doesNotMatch(v.message, /candidate/i)
})

test('weakSignalVerdict is free and warns', () => {
  const v = weakSignalVerdict()
  assert.equal(v.verdict_type, 'WEAK_SIGNAL')
  assert.equal(v.requires_payment, false)
})

test('noMatchVerdict: NEW LISTING, no pricing, MENU-only footer', () => {
  const v = noMatchVerdict()
  assert.equal(v.verdict_type, 'NEW_LISTING')
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /SAFETY CHECKLIST/)
  assert.doesNotMatch(v.message, /₦1,000/)
  assert.doesNotMatch(v.message, /CANCEL/)
  assert.match(v.message, /Reply MENU to return/)
})

test('knownScammerVerdict: free, EXTREME WARNING, EFCC named', () => {
  const v = knownScammerVerdict({
    confidence: 0.92, total_reports: 5, total_losses: 1500000, first_reported: '2026-03-15'
  })
  assert.equal(v.verdict_type, 'KNOWN_SCAMMER')
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /EXTREME WARNING/)
  assert.match(v.message, /EFCC/)
})

test('revealMessage renders unmasked numbers and full names', () => {
  const msg = revealMessage([
    { name: 'Chibuzo Rentals Properties', phones: ['+2348031234567'], platforms: ['facebook'], trust_score: 80, first_seen: '2026-05-29', first_price: 650000 }
  ])
  assert.match(msg, /Chibuzo Rentals Properties/)
  assert.match(msg, /\+2348031234567/)
  assert.doesNotMatch(msg, /XXX-XX/)
})
