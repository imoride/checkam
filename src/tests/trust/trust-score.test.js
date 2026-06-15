'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { tier, TIERS, BASE } = require('../../services/trust/trust-score')

test('BASE = 50 (matches plan)', () => {
  assert.equal(BASE, 50)
})

test('tier(95) returns Fully verified', () => {
  const t = tier(95)
  assert.equal(t.key, 'fully_verified')
  assert.equal(t.label, 'Fully verified')
  assert.equal(t.emoji, '🟢')
})

test('tier(90) returns Fully verified (boundary)', () => {
  assert.equal(tier(90).key, 'fully_verified')
})

test('tier(89) drops to Verified', () => {
  assert.equal(tier(89).key, 'verified')
})

test('tier(70) is Verified (boundary)', () => {
  assert.equal(tier(70).key, 'verified')
})

test('tier(69) drops to Unverified', () => {
  assert.equal(tier(69).key, 'unverified')
})

test('tier(50) is Unverified (boundary, baseline default)', () => {
  assert.equal(tier(50).key, 'unverified')
})

test('tier(49) drops to Caution', () => {
  assert.equal(tier(49).key, 'caution')
})

test('tier(30) is Caution (boundary)', () => {
  assert.equal(tier(30).key, 'caution')
})

test('tier(29) is High risk', () => {
  assert.equal(tier(29).key, 'high_risk')
})

test('tier(1) is High risk', () => {
  assert.equal(tier(1).key, 'high_risk')
})

test('tier(0) is Scammer (special)', () => {
  assert.equal(tier(0).key, 'scammer')
  assert.equal(tier(0).emoji, '⛔')
})

test('all tiers have label, emoji, key', () => {
  for (const t of TIERS) {
    assert.equal(typeof t.label, 'string')
    assert.equal(typeof t.key, 'string')
    assert.equal(typeof t.emoji, 'string')
    assert.ok(Number.isInteger(t.min))
  }
})

test('tier bands cover full 0-100 range without gaps', () => {
  for (let score = 0; score <= 100; score++) {
    const t = tier(score)
    assert.ok(t, `score ${score} returned no tier`)
  }
})
