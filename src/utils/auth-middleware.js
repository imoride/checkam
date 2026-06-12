'use strict'

const { verifyToken } = require('../services/auth/admin-auth')
const logger = require('./logger')

const ROLE_RANK = { owner: 4, admin: 3, moderator: 2, viewer: 1 }

function extractToken(req) {
  const h = req.headers.authorization || ''
  if (h.startsWith('Bearer ')) return h.slice(7).trim()
  return null
}

function requireAdmin(minRole = 'viewer') {
  return async (req, reply) => {
    const token = extractToken(req)
    if (!token) return reply.code(401).send({ error: 'auth_required' })
    let payload
    try { payload = verifyToken(token) }
    catch (err) {
      logger.debug({ err: err.message }, 'jwt verify failed')
      return reply.code(401).send({ error: 'invalid_token' })
    }
    if (payload.typ === 'refresh' || payload.typ === 'totp_challenge') {
      return reply.code(401).send({ error: 'wrong_token_type' })
    }
    const rank = ROLE_RANK[payload.role] || 0
    const needed = ROLE_RANK[minRole] || 0
    if (rank < needed) return reply.code(403).send({ error: 'forbidden' })
    req.admin = payload
  }
}

module.exports = { requireAdmin, ROLE_RANK }
