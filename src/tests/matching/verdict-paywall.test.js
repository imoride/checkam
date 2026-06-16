'use strict'

// Tests for the inverted paywall model:
//   CASE A (verified original)      → FREE, full unmasked details, no REVEAL
//   CASE B (suspicious re-poster)   → PAID, original poster masked + paywalled
//   CASE C (new listing)            → FREE, no contact details
//
// Principle: never charge a user to confirm they already have the right
// (original) person — only charge to reveal someone DIFFERENT (the hidden
// original behind a re-poster).

const test = require('node:test')
const assert = require('node:assert/strict')

require('module')._cache[require.resolve('../../config/supabase')] = { exports: {} }

const {
  verifiedOriginalVerdict,
  suspiciousRepostVerdict,
  newListingVerdict
} = require('../../services/matching/verdict-generator')

const ORIGINAL = {
  agent_id: 'a1',
  name: 'Precious Homes Ltd',
  primary_handle: 'precious_homes',
  is_placeholder: false,
  phones: ['+2348168936164'],
  platforms: ['instagram', 'tiktok'],
  first_seen: '2026-05-01',
  first_seen_source: 'platform',
  first_price: 1600000,
  trust_score: 82,
  listings_count: 3
}

test('CASE A — verified original is FREE with full unmasked details', () => {
  const v = verifiedOriginalVerdict({ userAgent: ORIGINAL, submission: { price: 1600000 }, stats: {} })
  assert.equal(v.verdict_type, 'VERIFIED_ORIGINAL')
  assert.equal(v.requires_payment, false)
  // Full, unmasked name + phone are shown directly — no REVEAL upsell.
  assert.match(v.message, /Precious Homes Ltd/)
  assert.match(v.message, /0816-893-6164/)        // formatPhone, not masked
  assert.match(v.message, /@precious_homes/)
  assert.doesNotMatch(v.message, /Reply REVEAL/)
  assert.doesNotMatch(v.message, /XXX-XX/)         // no masking artifacts
})

test('CASE A — placeholder source stays generic, still free', () => {
  const v = verifiedOriginalVerdict({
    userAgent: { is_placeholder: true, phones: [], platforms: [] },
    submission: {}, stats: {}
  })
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /Unidentified/)
  assert.doesNotMatch(v.message, /Reply REVEAL/)
})

test('CASE B — re-poster is PAID and the original is masked + paywalled', () => {
  const v = suspiciousRepostVerdict({
    userAgent: { name: 'Quick Deals', is_placeholder: false, phones: ['+2348090000000'], platforms: ['whatsapp'] },
    originalPoster: ORIGINAL,
    submission: { price: 2100000 },
    stats: { chainDepth: 2 }
  })
  assert.equal(v.verdict_type, 'SUSPICIOUS_REPOST')
  assert.equal(v.requires_payment, true)
  assert.match(v.message, /likely NOT the original/i)
  assert.match(v.message, /Reply REVEAL/)
  // The original poster's real name + full phone must NOT leak in the free preview.
  assert.doesNotMatch(v.message, /Precious Homes Ltd/)
  assert.doesNotMatch(v.message, /0816-893-6164/)
})

test('CASE C — new listing is FREE with no contact details', () => {
  const v = newListingVerdict({
    userAgent: { is_placeholder: true, phones: [], platforms: [] },
    submission: {}, stats: {}
  })
  assert.equal(v.verdict_type, 'NEW_LISTING')
  assert.equal(v.requires_payment, false)
  assert.doesNotMatch(v.message, /Reply REVEAL/)
})
