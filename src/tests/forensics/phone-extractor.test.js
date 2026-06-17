'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

// Stub config + ai/vision so we don't need env or Claude.
require('module')._cache[require.resolve('../../config/env')] = {
  exports: { PHONE_HASH_SALT: 'test-salt' }
}
require('module')._cache[require.resolve('../../services/ai/vision')] = {
  exports: { extractText: async () => '' }
}

const { findInText, extract } = require('../../services/forensics/phone-extractor')

test('findInText extracts +234 form', () => {
  assert.deepEqual(findInText('Call +2348031234567 now'), ['+2348031234567'])
})

test('findInText extracts 0-prefixed form and normalizes', () => {
  assert.deepEqual(findInText('Reach me on 08031234567'), ['+2348031234567'])
})

test('findInText dedupes when same number appears multiple times', () => {
  const res = findInText('+2348031234567 and 08031234567 same person')
  assert.deepEqual(res, ['+2348031234567'])
})

test('findInText finds multiple distinct numbers', () => {
  const res = findInText('Mr A 08031234567 Mr B 09099887766')
  assert.equal(res.length, 2)
  assert.ok(res.includes('+2348031234567'))
  assert.ok(res.includes('+2349099887766'))
})

test('findInText returns [] when no phone present', () => {
  assert.deepEqual(findInText('No numbers at all here'), [])
})

test('findInText rejects malformed numbers', () => {
  // Wrong network prefix (6) — not a valid Nigerian mobile.
  assert.deepEqual(findInText('call 0612345678'), [])
})

// Production bug: the agent's real number "+234 806 667 8410" (with spaces) was
// missed, so the bot fell back to the user's typed number. Separators must not
// break extraction.
test('findInText extracts numbers written with spaces / dashes / brackets', () => {
  assert.deepEqual(findInText('~ninobrownconsultant +234 806 667 8410'), ['+2348066678410'])
  assert.deepEqual(findInText('0803-123-4567'), ['+2348031234567'])
  assert.deepEqual(findInText('(0803) 123.4567'), ['+2348031234567'])
})

test('extract returns confidence 100 when phones found', async () => {
  const r = await extract({ text: '+2348031234567' })
  assert.equal(r.confidence, 100)
  assert.equal(r.signal_type, 'phone')
})

test('extract returns confidence 0 when nothing found', async () => {
  const r = await extract({ text: 'no phone' })
  assert.equal(r.confidence, 0)
  assert.deepEqual(r.value, [])
})
