'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { maskName, maskPhone, formatPhone, platformsLine, relativeDate } = require('../../services/messaging/formatter')

test('maskName: keeps business suffix, masks first/middle words', () => {
  assert.equal(maskName('Chibuzo Rentals Properties'), 'Chi***** R***** Properties')
})

test('maskName: two-word name without suffix masks both', () => {
  assert.equal(maskName('Promise People'), 'Pro***** P*****')
})

test('maskName: single word masked', () => {
  assert.equal(maskName('Daniel'), 'Dan*****')
})

test('maskName: handles missing input', () => {
  assert.equal(maskName(null), 'Unnamed agent')
  assert.equal(maskName(''), 'Unnamed agent')
})

test('maskPhone: +234 form → 0803-XXX-XX*7', () => {
  assert.equal(maskPhone('+2348031234567'), '0803-XXX-XX*7')
})

test('maskPhone: 0-prefix form → 0803-XXX-XX*7', () => {
  assert.equal(maskPhone('08031234567'), '0803-XXX-XX*7')
})

test('maskPhone: returns dash for nullish', () => {
  assert.equal(maskPhone(null), '—')
})

test('formatPhone: pretty 0803-123-4567 format', () => {
  assert.equal(formatPhone('+2348031234567'), '0803-123-4567')
  assert.equal(formatPhone('08031234567'), '0803-123-4567')
})

test('platformsLine: only renders detected platforms', () => {
  assert.equal(platformsLine(['facebook']), '✅ Facebook')
  assert.equal(platformsLine(['facebook', 'tiktok']), '✅ Facebook   ✅ TikTok')
  assert.equal(platformsLine([]), '—')
})

test('platformsLine: dedupes and ignores empties', () => {
  assert.equal(platformsLine(['facebook', 'facebook', null, '', 'tiktok']), '✅ Facebook   ✅ TikTok')
})

test('relativeDate: today/yesterday/N days', () => {
  const now = new Date('2026-06-12T00:00:00Z')
  assert.equal(relativeDate('2026-06-12', now), 'today')
  assert.equal(relativeDate('2026-06-11', now), 'yesterday')
  assert.equal(relativeDate('2026-05-29', now), '14 days ago')
})

test('relativeDate: months and years', () => {
  const now = new Date('2026-06-12T00:00:00Z')
  assert.equal(relativeDate('2026-03-12', now), '3 months ago')
  assert.equal(relativeDate('2024-06-12', now), '2 years ago')
})

test('relativeDate: handles bad input', () => {
  assert.equal(relativeDate(null), 'unknown date')
  assert.equal(relativeDate('not-a-date'), 'unknown date')
})
