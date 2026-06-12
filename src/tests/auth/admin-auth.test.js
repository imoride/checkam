'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

require('module')._cache[require.resolve('../../config/supabase')] = { exports: {} }

const {
  hashPassword, verifyPassword,
  generateTotpSecret, verifyTotp,
  generateBackupCodes,
  issueAccessToken, issueRefreshToken, verifyToken
} = require('../../services/auth/admin-auth')
const { authenticator } = require('otplib')

test('hashPassword + verifyPassword roundtrip', async () => {
  const hash = await hashPassword('correct-horse-battery-staple')
  assert.ok(await verifyPassword('correct-horse-battery-staple', hash))
  assert.equal(await verifyPassword('wrong', hash), false)
})

test('verifyPassword false-on-null without throwing', async () => {
  assert.equal(await verifyPassword(null, null), false)
  assert.equal(await verifyPassword('x', null), false)
})

test('generateTotpSecret returns secret + otpauth URI', () => {
  const { secret, otpauth } = generateTotpSecret('senator@checkam.ng')
  assert.ok(secret && secret.length > 10)
  assert.match(otpauth, /^otpauth:\/\/totp\/CheckAm/)
  assert.match(otpauth, /senator(%40|@)checkam\.ng/)
})

test('verifyTotp accepts the current TOTP code from same secret', () => {
  const { secret } = generateTotpSecret('x@y.z')
  const code = authenticator.generate(secret)
  assert.ok(verifyTotp(code, secret))
})

test('verifyTotp rejects a wrong code', () => {
  const { secret } = generateTotpSecret('x@y.z')
  assert.equal(verifyTotp('000000', secret), false)
})

test('generateBackupCodes returns N hex codes', () => {
  const codes = generateBackupCodes(8)
  assert.equal(codes.length, 8)
  for (const c of codes) assert.match(c, /^[A-F0-9]{10}$/)
})

test('issue/verify access token roundtrip', () => {
  const tok = issueAccessToken({ id: 'u1', role: 'owner', email: 'a@b.c' })
  const payload = verifyToken(tok)
  assert.equal(payload.sub, 'u1')
  assert.equal(payload.role, 'owner')
})

test('refresh token has typ=refresh', () => {
  const { token, jti } = issueRefreshToken({ id: 'u1' })
  const payload = verifyToken(token)
  assert.equal(payload.typ, 'refresh')
  assert.ok(jti && jti.length === 32)
})

test('verifyToken rejects tampered tokens', () => {
  const tok = issueAccessToken({ id: 'u1', role: 'owner', email: 'a@b.c' })
  const tampered = tok.slice(0, -3) + 'AAA'
  assert.throws(() => verifyToken(tampered))
})
