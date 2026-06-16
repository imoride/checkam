'use strict'

// The clean 3-output model (PART 7/8):
//   NEW_LISTING       → free, only fields we actually have, no invention
//   VERIFIED_ORIGINAL → free, full unmasked details
//   SUSPICIOUS_REPOST → paid, original poster LOCKED behind the paywall
// No signal counts, no fabricated fees/packages, no trust %, no source chain.

const test = require('node:test')
const assert = require('node:assert/strict')

require('module')._cache[require.resolve('../../config/supabase')] = { exports: {} }

const {
  verifiedOriginalVerdict,
  suspiciousRepostVerdict,
  newListingVerdict
} = require('../../services/matching/verdict-generator')

const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString()

const ORIGINAL = {
  agent_id: 'a1',
  name: 'Precious Homes Ltd',
  primary_handle: 'precious_homes',
  is_placeholder: false,
  phones: ['+2348168936164'],
  platforms: ['instagram', 'tiktok'],
  first_seen: sevenDaysAgo,
  first_price: 1600000,
  listings_count: 3
}

test('VERIFIED_ORIGINAL — free, shows @handle + full phone, no paywall', () => {
  const v = verifiedOriginalVerdict({ userAgent: ORIGINAL, submission: { price: 1600000, location: 'Owerri' } })
  assert.equal(v.verdict_type, 'VERIFIED_ORIGINAL')
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /Verified original poster/)
  assert.match(v.message, /@precious_homes/)
  assert.match(v.message, /0816-893-6164/)        // full, unmasked
  assert.match(v.message, /7 days ago/)
  assert.match(v.message, /Owerri/)
  assert.doesNotMatch(v.message, /REVEAL/)
  // No fabricated fee/package/trust clutter.
  assert.doesNotMatch(v.message, /Agent fee|Total package|Trust score|matching listing/i)
})

test('NEW_LISTING — free, omits unknown fields, phone shows "not detected"', () => {
  const v = newListingVerdict({
    userAgent: { is_placeholder: true, phones: [], platforms: [] },
    submission: {}   // no price, no location
  })
  assert.equal(v.verdict_type, 'NEW_LISTING')
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /New listing/)
  assert.match(v.message, /Phone: not detected/)
  assert.doesNotMatch(v.message, /Asking:/)       // omitted, not fabricated
  assert.doesNotMatch(v.message, /Location:/)
  assert.doesNotMatch(v.message, /REVEAL/)
})

test('SUSPICIOUS_REPOST — paid, original LOCKED, shows markup math', () => {
  const v = suspiciousRepostVerdict({
    userAgent: { primary_handle: 'quick_deals', is_placeholder: false, phones: ['+2348090000000'], platforms: ['whatsapp'] },
    originalPoster: ORIGINAL,
    submission: { price: 2100000 }
  })
  assert.equal(v.verdict_type, 'SUSPICIOUS_REPOST')
  assert.equal(v.requires_payment, true)
  assert.match(v.message, /Possible scam/)
  assert.match(v.message, /@quick_deals.*NOT the original/s)
  assert.match(v.message, /Name: \[locked\]/)
  assert.match(v.message, /Phone: \[locked\]/)
  assert.match(v.message, /Markup: ₦500,000/)
  assert.match(v.message, /Reply REVEAL/)
  // The original's real identity must never leak in the free preview.
  assert.doesNotMatch(v.message, /Precious Homes Ltd/)
  assert.doesNotMatch(v.message, /0816-893-6164/)
  assert.doesNotMatch(v.message, /precious_homes/)
})
