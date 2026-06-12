'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

require('module')._cache[require.resolve('../../config/supabase')] = { exports: {} }

const { issueAccessToken, issueRefreshToken } = require('../../services/auth/admin-auth')
const { requireAdmin, ROLE_RANK } = require('../../utils/auth-middleware')

function mockReplyChain() {
  const calls = []
  const reply = {
    code(c) { calls.push({ code: c }); reply._code = c; return reply },
    send(body) { calls.push({ send: body }); reply._body = body; return reply },
    calls
  }
  return reply
}

test('requireAdmin: 401 without Bearer header', async () => {
  const req = { headers: {} }
  const reply = mockReplyChain()
  await requireAdmin('viewer')(req, reply)
  assert.equal(reply._code, 401)
  assert.equal(reply._body.error, 'auth_required')
})

test('requireAdmin: 401 with junk token', async () => {
  const req = { headers: { authorization: 'Bearer notatoken' } }
  const reply = mockReplyChain()
  await requireAdmin('viewer')(req, reply)
  assert.equal(reply._code, 401)
  assert.equal(reply._body.error, 'invalid_token')
})

test('requireAdmin: 401 with refresh token used as access', async () => {
  const { token } = issueRefreshToken({ id: 'u' })
  const req = { headers: { authorization: `Bearer ${token}` } }
  const reply = mockReplyChain()
  await requireAdmin('viewer')(req, reply)
  assert.equal(reply._code, 401)
  assert.equal(reply._body.error, 'wrong_token_type')
})

test('requireAdmin: 403 when role rank too low', async () => {
  const tok = issueAccessToken({ id: 'u', role: 'viewer', email: 'a@b.c' })
  const req = { headers: { authorization: `Bearer ${tok}` } }
  const reply = mockReplyChain()
  await requireAdmin('admin')(req, reply)
  assert.equal(reply._code, 403)
  assert.equal(reply._body.error, 'forbidden')
})

test('requireAdmin: passes when role sufficient', async () => {
  const tok = issueAccessToken({ id: 'u', role: 'owner', email: 'a@b.c' })
  const req = { headers: { authorization: `Bearer ${tok}` } }
  const reply = mockReplyChain()
  await requireAdmin('admin')(req, reply)
  // should NOT have sent a response
  assert.equal(reply._code, undefined)
  assert.equal(req.admin.role, 'owner')
})

test('ROLE_RANK ordering owner > admin > moderator > viewer', () => {
  assert.ok(ROLE_RANK.owner > ROLE_RANK.admin)
  assert.ok(ROLE_RANK.admin > ROLE_RANK.moderator)
  assert.ok(ROLE_RANK.moderator > ROLE_RANK.viewer)
})
