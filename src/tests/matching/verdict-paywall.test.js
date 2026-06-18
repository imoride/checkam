'use strict'

// The rebuilt verdict messages. VERIFIED means the submitted phone is genuinely
// ON the listing; MISMATCH warns when it is NOT and shows the real number;
// UNVERIFIED means no number was readable; STOLEN locks a different DB owner.

const test = require('node:test')
const assert = require('node:assert/strict')

require('module')._cache[require.resolve('../../config/supabase')] = { exports: {} }

const {
  verifiedVerdict, mismatchVerdict, unverifiedVerdict, stolenListingVerdict
} = require('../../services/matching/verdict-generator')

const FAKE = '+2349030216602'
const REAL = '+2348066678410'

test('VERIFIED — confirms the number matches and shows the owner', () => {
  const v = verifiedVerdict({
    owner: null, submittedPhone: REAL, submission: { price: 1200000, location: 'Owerri' },
    listingPhones: [REAL], ownerHandleStr: 'ninobrownconsultant'
  })
  assert.equal(v.verdict_type, 'VERIFIED')
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /same number on this listing/i)
  assert.match(v.message, /@ninobrownconsultant/)
  assert.match(v.message, /0806-667-8410/)
})

test('MISMATCH — warns the typed number is NOT on the listing and shows the real one', () => {
  const v = mismatchVerdict({
    owner: null, submittedPhone: FAKE, submission: { price: 1200000 },
    listingPhones: [REAL], ownerHandleStr: 'ninobrownconsultant'
  })
  assert.equal(v.verdict_type, 'MISMATCH')
  assert.equal(v.requires_payment, false)            // the real number is public on the post
  assert.match(v.message, /does NOT match/i)
  assert.match(v.message, /0903-021-6602/)            // the fake number, echoed
  assert.match(v.message, /0806-667-8410/)            // the REAL number, shown
  assert.match(v.message, /@ninobrownconsultant/)     // the owner
})

test('UNVERIFIED — no number readable; never claims verified', () => {
  const v = unverifiedVerdict({ submittedPhone: FAKE, owner: null, submission: { price: 1200000 }, ownerHandleStr: null })
  assert.equal(v.verdict_type, 'UNVERIFIED')
  assert.equal(v.requires_payment, false)
  assert.match(v.message, /could not find any way to identify/i)
  assert.match(v.message, /NOT confirmed/)
  assert.doesNotMatch(v.message, /✅ Verified/)
})

test('STOLEN_LISTING — different DB owner stays locked behind the paywall', () => {
  const v = stolenListingVerdict({
    owner: { is_placeholder: true, phones: ['+2348168936164'], first_seen: new Date().toISOString(), first_price: 1000000 },
    submission: { price: 1500000 }
  })
  assert.equal(v.verdict_type, 'STOLEN_LISTING')
  assert.equal(v.requires_payment, true)
  assert.match(v.message, /\[locked\]/)
  assert.doesNotMatch(v.message, /\+2348168936164/)
})
