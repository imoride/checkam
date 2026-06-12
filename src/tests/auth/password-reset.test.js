'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

require('module')._cache[require.resolve('../../config/supabase')] = { exports: {} }

const { hashToken, TOKEN_TTL_MINUTES } = require('../../services/auth/password-reset')

test('hashToken is deterministic and SHA-256 hex', () => {
  const a = hashToken('abc')
  const b = hashToken('abc')
  assert.equal(a, b)
  assert.equal(a.length, 64)
  assert.match(a, /^[a-f0-9]{64}$/)
})

test('hashToken differs across inputs', () => {
  assert.notEqual(hashToken('one'), hashToken('two'))
})

test('TOKEN_TTL_MINUTES is 30 per spec', () => {
  assert.equal(TOKEN_TTL_MINUTES, 30)
})
