'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { extract } = require('../../services/forensics/price-extractor')

// THE REGRESSION: a forwarded Reel with no WhatsApp caption — the rent is burned
// into the video and only reachable via frame OCR (input.ocrText). Before the
// fix, price-extractor never saw it and the verdict said "price not detected".
test('extracts rent from burned-in video caption (ocrText only)', () => {
  const ocrText =
    'FOR RENT: SELFCOMPOUND DUPLEX: SIX(6) BEDROOM, (7)BATH\n' +
    'ROCHAS BACKGATE OFF AKWAKUMA JUNCTION, OWERRI ₦3.5M /YR'
  const r = extract({ ocrText })
  assert.equal(r.value.value_naira, 3500000)
  assert.equal(r.value.period, 'yearly')
  assert.ok(r.value.package, 'package breakdown should be present')
  assert.equal(r.value.package.agent_fee_naira, 350000)
  assert.equal(r.value.package.total_package_naira, 4200000)
  assert.equal(r.value.package.estimated, true)
})

test('typed caption price still works (regression guard)', () => {
  const r = extract({ text: 'Going for ₦1,600,000 per year' })
  assert.equal(r.value.value_naira, 1600000)
  assert.equal(r.value.package.total_package_naira, 1920000)
})

test('uses an explicitly stated agency fee instead of the estimate', () => {
  const r = extract({ ocrText: 'Rent ₦2,000,000/yr. Agency fee ₦150,000.' })
  assert.equal(r.value.value_naira, 2000000)
  assert.equal(r.value.package.agent_fee_naira, 150000)
  assert.equal(r.value.package.estimated, false)
})

test('merges OCR text with typed caption and transcript', () => {
  const r = extract({ text: 'house tour', ocrText: 'price ₦900k yearly', transcript: 'call me' })
  assert.equal(r.value.value_naira, 900000)
})

test('returns null with confidence 0 when no price anywhere', () => {
  const r = extract({ text: 'lovely duplex, dm for details', ocrText: 'FOR RENT in Owerri' })
  assert.equal(r.value, null)
  assert.equal(r.confidence, 0)
})

test('ignores absurd numbers that are not rents', () => {
  // 256 views / follower counts must not be mistaken for a price.
  const r = extract({ ocrText: '256 views | Reel by Owerri Agent' })
  assert.equal(r.value, null)
})
