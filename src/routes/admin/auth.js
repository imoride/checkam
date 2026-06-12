'use strict'

const adminAuth = require('../../services/auth/admin-auth')
const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')

const loginSchema = {
  body: {
    type: 'object',
    required: ['email', 'password'],
    properties: {
      email: { type: 'string', format: 'email', maxLength: 200 },
      password: { type: 'string', minLength: 8, maxLength: 200 }
    },
    additionalProperties: false
  }
}

const totpSchema = {
  body: {
    type: 'object',
    required: ['challenge', 'totp_code'],
    properties: {
      challenge: { type: 'string' },
      totp_code: { type: 'string', minLength: 6, maxLength: 16 }
    },
    additionalProperties: false
  }
}

const refreshSchema = {
  body: {
    type: 'object',
    required: ['refresh_token'],
    properties: { refresh_token: { type: 'string' } },
    additionalProperties: false
  }
}

async function plugin(fastify) {
  fastify.post('/admin/auth/login', { schema: loginSchema }, async (req, reply) => {
    const res = await adminAuth.login(req.body)
    if (!res.ok) return reply.code(401).send({ error: res.reason })
    await supabase.from('audit_log').insert({
      action: res.requires_totp ? 'ADMIN_LOGIN_TOTP_CHALLENGE' : 'ADMIN_LOGIN',
      actor_id: null,
      metadata: { email: req.body.email },
      ip: req.ip,
      user_agent: req.headers['user-agent']
    })
    return res
  })

  fastify.post('/admin/auth/verify-2fa', { schema: totpSchema }, async (req, reply) => {
    const res = await adminAuth.verifyChallenge(req.body)
    if (!res.ok) return reply.code(401).send({ error: res.reason })
    await supabase.from('audit_log').insert({
      action: 'ADMIN_LOGIN_2FA_OK',
      actor_id: res.user.id,
      ip: req.ip,
      user_agent: req.headers['user-agent']
    })
    return res
  })

  fastify.post('/admin/auth/refresh', { schema: refreshSchema }, async (req, reply) => {
    const res = await adminAuth.refresh(req.body)
    if (!res.ok) return reply.code(401).send({ error: res.reason })
    return res
  })

  fastify.post('/admin/auth/logout', async (req, reply) => {
    // With pure JWT we can't truly revoke until we add a deny-list (Phase 4).
    // For now log the event and let the client drop tokens.
    logger.info({ ip: req.ip }, 'admin logout')
    return { ok: true }
  })
}

module.exports = plugin
