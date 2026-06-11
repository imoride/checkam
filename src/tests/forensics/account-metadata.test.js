'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { isThrowaway, extract } = require('../../services/forensics/account-metadata')

test('isThrowaway: brand new account', () => {
  assert.equal(isThrowaway({ accountAgeDays: 7, followerCount: 200, postCount: 50, hasProfilePic: true }), true)
})

test('isThrowaway: tiny network + few posts', () => {
  assert.equal(isThrowaway({ accountAgeDays: 400, followerCount: 5, postCount: 2, hasProfilePic: true }), true)
})

test('isThrowaway: no profile pic', () => {
  assert.equal(isThrowaway({ accountAgeDays: 400, followerCount: 200, postCount: 50, hasProfilePic: false }), true)
})

test('isThrowaway: established account returns false', () => {
  assert.equal(isThrowaway({ accountAgeDays: 800, followerCount: 1200, postCount: 200, hasProfilePic: true }), false)
})

test('extract returns null when no account info', async () => {
  const r = await extract({})
  assert.equal(r.value, null)
})

test('extract scores throwaway high', async () => {
  const r = await extract({
    handle: '@new_user',
    platform: 'facebook',
    account: { accountAgeDays: 3, followerCount: 1, postCount: 1, hasProfilePic: false }
  })
  assert.equal(r.value.throwaway_score, 90)
})
