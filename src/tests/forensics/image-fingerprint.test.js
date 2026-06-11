'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { hammingBigInt, bigintToSignedString } = require('../../services/forensics/image-fingerprint')

test('hammingBigInt: identical hashes have distance 0', () => {
  assert.equal(hammingBigInt(0n, 0n), 0)
  assert.equal(hammingBigInt(0xdeadbeefn, 0xdeadbeefn), 0)
})

test('hammingBigInt: distance for known patterns', () => {
  assert.equal(hammingBigInt(0n, 1n), 1)
  assert.equal(hammingBigInt(0n, 0xffn), 8)
  assert.equal(hammingBigInt(0xff00n, 0x00ffn), 16)
})

test('bigintToSignedString fits into Postgres int8 range', () => {
  const max64 = (1n << 64n) - 1n
  const s = bigintToSignedString(max64)
  assert.equal(s, '-1') // two's complement: all-ones = -1
  assert.equal(bigintToSignedString(0n), '0')
  assert.equal(bigintToSignedString(1n), '1')
})

// TODO(blocked-on-sharp): real fingerprint() requires sharp + a JPEG buffer.
// Will add a fixture-based test in Phase 3 with checked-in sample images.
