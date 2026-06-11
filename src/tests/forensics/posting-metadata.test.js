'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { detectPlatform, postedAtBucket, extract } = require('../../services/forensics/posting-metadata')

test('detectPlatform handles known hosts', () => {
  assert.equal(detectPlatform('https://www.facebook.com/foo/posts/1'), 'facebook')
  assert.equal(detectPlatform('https://instagram.com/p/abc'), 'instagram')
  assert.equal(detectPlatform('https://www.tiktok.com/@x/video/1'), 'tiktok')
  assert.equal(detectPlatform('https://x.com/handle/status/1'), 'twitter')
  assert.equal(detectPlatform('https://jiji.ng/owerri/houses-apartments-for-rent/1'), 'jiji')
})

test('detectPlatform returns other for unknown', () => {
  assert.equal(detectPlatform('https://example.com/x'), 'other')
})

test('detectPlatform returns null for nullish', () => {
  assert.equal(detectPlatform(null), null)
  assert.equal(detectPlatform(undefined), null)
})

test('postedAtBucket converts to WAT', () => {
  // 2026-01-01T11:00:00Z → 12:00 WAT, Thursday (dow=4)
  const b = postedAtBucket('2026-01-01T11:00:00Z')
  assert.equal(b.hour, 12)
  assert.equal(b.dow, 4)
})

test('postedAtBucket returns null for invalid input', () => {
  assert.equal(postedAtBucket(null), null)
  assert.equal(postedAtBucket('not-a-date'), null)
})

test('extract returns null value when no inputs', async () => {
  const r = await extract({})
  assert.equal(r.value, null)
  assert.equal(r.confidence, 0)
})

test('extract returns 60 confidence with platform detected', async () => {
  const r = await extract({ url: 'https://facebook.com/x', postedAt: '2026-01-01T08:00:00Z' })
  assert.equal(r.value.platform, 'facebook')
  assert.equal(r.confidence, 60)
})
