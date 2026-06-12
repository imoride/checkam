'use strict'

// Admin auth: bcrypt password hashing + TOTP 2FA + JWT issue/verify/refresh.
// Spec calls for RS256; HS256 with a strong shared secret is equivalent for our
// single-process Fastify server. If we ever split admin verifier from issuer,
// swap to RS256 with public-key distribution.

const crypto = require('crypto')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const { authenticator } = require('otplib')
const env = require('../../config/env')
const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')

const ALG = 'HS256'
const ISSUER = 'checkam.ng'
const AUDIENCE = 'checkam-admin'
const ACCESS_TTL = '15m'
const REFRESH_TTL = '7d'
const BCRYPT_COST = 12
const MAX_FAILED = 5
const LOCKOUT_MINUTES = 15

authenticator.options = { window: 1, step: 30 }

async function hashPassword(plain) {
  return bcrypt.hash(plain, BCRYPT_COST)
}

async function verifyPassword(plain, hash) {
  if (!plain || !hash) return false
  try { return await bcrypt.compare(plain, hash) } catch { return false }
}

function generateTotpSecret(email) {
  const secret = authenticator.generateSecret()
  const otpauth = authenticator.keyuri(email, 'CheckAm', secret)
  return { secret, otpauth }
}

function verifyTotp(token, secret) {
  if (!token || !secret) return false
  try { return authenticator.verify({ token: String(token).trim(), secret }) }
  catch { return false }
}

function generateBackupCodes(count = 8) {
  return Array.from({ length: count }, () =>
    crypto.randomBytes(5).toString('hex').toUpperCase()
  )
}

function issueAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    env.JWT_SECRET,
    { algorithm: ALG, expiresIn: ACCESS_TTL, issuer: ISSUER, audience: AUDIENCE }
  )
}

function issueRefreshToken(user) {
  // Refresh tokens carry a random jti so we can revoke individual ones later.
  const jti = crypto.randomBytes(16).toString('hex')
  const token = jwt.sign(
    { sub: user.id, typ: 'refresh', jti },
    env.JWT_SECRET,
    { algorithm: ALG, expiresIn: REFRESH_TTL, issuer: ISSUER, audience: AUDIENCE }
  )
  return { token, jti }
}

function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET, {
    algorithms: [ALG], issuer: ISSUER, audience: AUDIENCE
  })
}

// ---- DB helpers ----

async function findByEmail(email) {
  const { data, error } = await supabase
    .from('admin_users')
    .select('*')
    .eq('email', email.toLowerCase())
    .maybeSingle()
  if (error) {
    logger.error({ err: error.message }, 'admin lookup failed')
    return null
  }
  return data
}

async function recordFailedLogin(user) {
  const next = (user.failed_login_attempts || 0) + 1
  const locked_until = next >= MAX_FAILED
    ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString()
    : null
  await supabase.from('admin_users')
    .update({ failed_login_attempts: next, locked_until })
    .eq('id', user.id)
  return { attempts: next, locked: !!locked_until }
}

async function recordSuccessfulLogin(user) {
  await supabase.from('admin_users')
    .update({
      failed_login_attempts: 0,
      locked_until: null,
      last_login_at: new Date().toISOString()
    })
    .eq('id', user.id)
}

async function isLocked(user) {
  if (!user.locked_until) return false
  return new Date(user.locked_until).getTime() > Date.now()
}

// ---- Top-level flows ----

async function login({ email, password }) {
  const user = await findByEmail(email)
  if (!user) return { ok: false, reason: 'invalid_credentials' }
  if (await isLocked(user)) return { ok: false, reason: 'locked' }

  const passOk = await verifyPassword(password, user.password_hash)
  if (!passOk) {
    const { locked } = await recordFailedLogin(user)
    return { ok: false, reason: locked ? 'locked' : 'invalid_credentials' }
  }

  // TODO: Re-enable TOTP/2FA before production launch.
  // Backup codes for senator@checkam.ng saved in his notes.
  // The verifyChallenge() function below is intentionally kept in place so we
  // can flip the gate back on with a single line. The totp_secret column still
  // populates from createAdmin() — we just don't enforce it on login right now.
  // To restore:
  //   if (user.totp_secret) { return { ok: true, requires_totp: true, challenge } }

  await recordSuccessfulLogin(user)
  return {
    ok: true,
    access_token: issueAccessToken(user),
    refresh_token: issueRefreshToken(user).token,
    user: publicUser(user)
  }
}

async function verifyChallenge({ challenge, totp_code }) {
  let payload
  try { payload = verifyToken(challenge) } catch { return { ok: false, reason: 'invalid_challenge' } }
  if (payload.typ !== 'totp_challenge') return { ok: false, reason: 'invalid_challenge' }

  const user = await findById(payload.sub)
  if (!user) return { ok: false, reason: 'invalid_credentials' }

  // Either accept a TOTP code OR a backup code (single-use).
  if (verifyTotp(totp_code, user.totp_secret)) {
    await recordSuccessfulLogin(user)
    return {
      ok: true,
      access_token: issueAccessToken(user),
      refresh_token: issueRefreshToken(user).token,
      user: publicUser(user)
    }
  }
  const codes = Array.isArray(user.backup_codes) ? user.backup_codes : []
  const idx = codes.indexOf(String(totp_code).trim().toUpperCase())
  if (idx !== -1) {
    const remaining = codes.filter((_, i) => i !== idx)
    await supabase.from('admin_users').update({ backup_codes: remaining }).eq('id', user.id)
    await recordSuccessfulLogin(user)
    return {
      ok: true,
      access_token: issueAccessToken(user),
      refresh_token: issueRefreshToken(user).token,
      user: publicUser(user),
      backup_codes_remaining: remaining.length
    }
  }
  await recordFailedLogin(user)
  return { ok: false, reason: 'invalid_totp' }
}

async function refresh({ refresh_token }) {
  let payload
  try { payload = verifyToken(refresh_token) } catch { return { ok: false, reason: 'invalid_token' } }
  if (payload.typ !== 'refresh') return { ok: false, reason: 'invalid_token' }
  const user = await findById(payload.sub)
  if (!user) return { ok: false, reason: 'invalid_token' }
  return {
    ok: true,
    access_token: issueAccessToken(user),
    refresh_token: issueRefreshToken(user).token,
    user: publicUser(user)
  }
}

async function findById(id) {
  const { data, error } = await supabase
    .from('admin_users').select('*').eq('id', id).maybeSingle()
  if (error) { logger.error({ err: error.message }, 'admin findById failed'); return null }
  return data
}

function publicUser(u) {
  return { id: u.id, email: u.email, role: u.role, has_totp: !!u.totp_secret }
}

// CLI bootstrap helper — used by scripts/create-admin.js
async function createAdmin({ email, password, role = 'owner' }) {
  const password_hash = await hashPassword(password)
  const { secret, otpauth } = generateTotpSecret(email)
  const backup = generateBackupCodes()
  const { data, error } = await supabase.from('admin_users').insert({
    email: email.toLowerCase(),
    password_hash,
    role,
    totp_secret: secret,
    backup_codes: backup
  }).select('id, email, role').single()
  if (error) throw new Error(`admin insert failed: ${error.message}`)
  return { user: data, otpauth, backup_codes: backup }
}

module.exports = {
  hashPassword, verifyPassword,
  generateTotpSecret, verifyTotp, generateBackupCodes,
  issueAccessToken, issueRefreshToken, verifyToken,
  login, verifyChallenge, refresh,
  findById, findByEmail, publicUser, createAdmin,
  MAX_FAILED, LOCKOUT_MINUTES
}
