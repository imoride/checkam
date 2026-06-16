'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { extractHandleFromOCR } = require('../../services/forensics/screenshot-handle')

test('extracts handle from IG chrome — "owerriagent ✓ Follow"', () => {
  const ocr =
    'owerriagent ✓ Follow\n' +
    '🎵 Asa - Show Me Off\n' +
    'FOR RENT: SELFCOMPOUND BUNGALOW; FOUR(4) BEDROOM, (4)BATH\n' +
    'HISPACON OFF EGBU EXPRESS ROAD, OWERRI ₦2.5M /YR'
  const result = extractHandleFromOCR(ocr)
  assert.ok(result, 'should return a result')
  assert.equal(result.handle, 'owerriagent')
})

test('extracts handle from TikTok chrome — "@propertyking" explicit at-prefix', () => {
  const ocr =
    '@propertyking\n' +
    'House for rent Owerri ₦1.5M yearly\n' +
    '☎ 0803 111 2222'
  const result = extractHandleFromOCR(ocr)
  assert.ok(result, 'should return a result')
  assert.equal(result.handle, 'propertyking')
})

test('extracts handle with verified badge (✅) instead of Follow', () => {
  const ocr = 'owerriproperties ✅\nFOR RENT: 3 BEDROOM FLAT'
  const result = extractHandleFromOCR(ocr)
  assert.ok(result)
  assert.equal(result.handle, 'owerriproperties')
})

test('returns null for plain property caption — no platform chrome', () => {
  const ocr =
    'FOR RENT: 4 BEDROOM DUPLEX\n' +
    'ROCHAS BACKGATE, OWERRI ₦3.5M/YR\n' +
    'Call 0803 555 6666'
  const result = extractHandleFromOCR(ocr)
  assert.equal(result, null)
})

test('rejects short noise words (< 3 chars) before Follow', () => {
  // "at" is 2 chars — should not be captured as a handle
  const ocr = 'at Follow\nSome property caption'
  const result = extractHandleFromOCR(ocr)
  assert.equal(result, null)
})

test('returns null for empty or null input', () => {
  assert.equal(extractHandleFromOCR(null), null)
  assert.equal(extractHandleFromOCR(''), null)
  assert.equal(extractHandleFromOCR('   '), null)
})
