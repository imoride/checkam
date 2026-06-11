'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

require('module')._cache[require.resolve('../../config/env')] = {
  exports: { PHONE_HASH_SALT: 'test-salt' }
}

const { hashPhone, normalizeNigerianPhone, timingSafeEqualHex } = require('../../utils/crypto')

test('hashPhone deterministic + 64 hex chars', () => {
  const h1 = hashPhone('+2348031234567')
  const h2 = hashPhone('+2348031234567')
  assert.equal(h1, h2)
  assert.equal(h1.length, 64)
})

test('hashPhone differs for different numbers', () => {
  assert.notEqual(hashPhone('+2348031234567'), hashPhone('+2348039999999'))
})

test('normalizeNigerianPhone: 0-prefix → +234', () => {
  assert.equal(normalizeNigerianPhone('08031234567'), '+2348031234567')
})

test('normalizeNigerianPhone: existing +234 untouched', () => {
  assert.equal(normalizeNigerianPhone('+2348031234567'), '+2348031234567')
})

test('normalizeNigerianPhone: 234 prefix gets +', () => {
  assert.equal(normalizeNigerianPhone('2348031234567'), '+2348031234567')
})

test('normalizeNigerianPhone: strips spaces and punctuation', () => {
  assert.equal(normalizeNigerianPhone('+234 803 123 4567'), '+2348031234567')
  assert.equal(normalizeNigerianPhone('0803-123-4567'), '+2348031234567')
})

test('timingSafeEqualHex matches identical strings', () => {
  assert.equal(timingSafeEqualHex('abc123', 'abc123'), true)
})

test('timingSafeEqualHex rejects length mismatch without throwing', () => {
  assert.equal(timingSafeEqualHex('abc', 'abc123'), false)
})
