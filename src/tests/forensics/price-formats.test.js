'use strict'

// FIX 3 — price-extractor robustness across the messy real-world formats
// Nigerian agents actually post (slang, spelled magnitudes, period shorthand).

const test = require('node:test')
const assert = require('node:assert/strict')

const price = require('../../services/forensics/price-extractor')

const YEARLY_2_5M = [
  'FOR RENT 2.5M /YR',
  'N2.5M yearly',
  '2.5 million yearly',
  '2,500,000 annum',
  '2.5m / annum',
  'rent is 2.5milly yearly'
]

for (const caption of YEARLY_2_5M) {
  test(`extracts ₦2,500,000 yearly from: ${caption}`, () => {
    const r = price.extract({ text: caption })
    assert.ok(r.value, 'should find a price')
    assert.equal(r.value.value_naira, 2500000)
    assert.equal(r.value.period, 'yearly')
  })
}

const MONTHLY_650K = ['650K monthly', '650k mthly', '650k / mth']
for (const caption of MONTHLY_650K) {
  test(`extracts ₦650,000 monthly from: ${caption}`, () => {
    const r = price.extract({ text: caption })
    assert.ok(r.value)
    assert.equal(r.value.value_naira, 650000)
    assert.equal(r.value.period, 'monthly')
  })
}

test('price extraction runs on OCR text (no typed caption)', () => {
  const r = price.extract({ text: null, ocrText: 'HISPACON OFF EGBU EXPRESS ROAD ₦2.5M /YR' })
  assert.ok(r.value)
  assert.equal(r.value.value_naira, 2500000)
})
