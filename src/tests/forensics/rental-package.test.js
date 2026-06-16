'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { computePackage } = require('../../services/forensics/rental-package')

test('estimates agent + legal at 10% each and totals the package', () => {
  const p = computePackage({ rent_naira: 3500000, period: 'yearly' })
  assert.equal(p.rent_naira, 3500000)
  assert.equal(p.agent_fee_naira, 350000)
  assert.equal(p.agreement_fee_naira, 350000)
  assert.equal(p.total_package_naira, 4200000) // rent + 10% + 10%
  assert.equal(p.caution_fee_naira, null)
  assert.equal(p.estimated, true)
  assert.equal(p.period, 'yearly')
})

test('uses itemised fees and drops the estimated flag when both are given', () => {
  const p = computePackage({ rent_naira: 2000000, agentFee: 150000, agreementFee: 100000 })
  assert.equal(p.agent_fee_naira, 150000)
  assert.equal(p.agreement_fee_naira, 100000)
  assert.equal(p.total_package_naira, 2250000)
  assert.equal(p.estimated, false)
})

test('includes a stated caution deposit in the total', () => {
  const p = computePackage({ rent_naira: 1000000, cautionFee: 200000 })
  assert.equal(p.caution_fee_naira, 200000)
  assert.equal(p.total_package_naira, 1400000) // 1m + 100k + 100k + 200k
  assert.equal(p.estimated, true) // primary fees were still estimated
})

test('returns null for missing or non-positive rent', () => {
  assert.equal(computePackage({ rent_naira: 0 }), null)
  assert.equal(computePackage({ rent_naira: -5 }), null)
  assert.equal(computePackage({}), null)
  assert.equal(computePackage(), null)
})

test('defaults period to yearly when not supplied', () => {
  assert.equal(computePackage({ rent_naira: 800000 }).period, 'yearly')
})
