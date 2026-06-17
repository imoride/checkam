'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { extractLocation } = require('../../services/forensics/location-extractor')

test('extracts an "off ... Road" phrase', () => {
  const r = extractLocation('FOR RENT 3 BEDROOM, HISPACON OFF EGBU EXPRESS ROAD, OWERRI ₦2.5M /YR')
  assert.match(r, /Egbu Express Road/i)
})

test('falls back to a known place name', () => {
  assert.match(extractLocation('Nice selfcon in Aladinma for rent'), /Aladinma/i)
  assert.match(extractLocation('Lovely flat in Lekki Lagos'), /Lekki|Lagos/i)
})

test('returns null when no location is present (no invention)', () => {
  assert.equal(extractLocation('Lovely 2 bedroom flat available now, call me'), null)
  assert.equal(extractLocation(''), null)
  assert.equal(extractLocation(null), null)
})

test('does not match "ph" inside another word', () => {
  assert.equal(extractLocation('send me your phone number'), null)
})

test('does not mistake an agency name for a location (regression)', () => {
  // "By Legit Jinny Real Estate" must NOT be extracted as a location.
  assert.equal(extractLocation('Nice flat available. By Legit Jinny Real Estate'), null)
})
