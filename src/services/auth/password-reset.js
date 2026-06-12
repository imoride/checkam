'use strict'

const crypto = require('crypto')
const supabase = require('../../config/supabase')
const env = require('../../config/env')
const logger = require('../../utils/logger')
const adminAuth = require('./admin-auth')
const email = require('../email/sender')

const TOKEN_TTL_MINUTES = 30
const TOKEN_BYTES = 32 // 64-char hex

function hashToken(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex')
}

async function requestReset({ email: address, ip, user_agent }) {
  const user = await adminAuth.findByEmail(address)
  // Return success regardless of whether email exists — protects against
  // account enumeration. The attacker can't tell if an address is registered.
  if (!user) {
    logger.info({ email: address }, 'password reset requested for unknown address')
    return { ok: true }
  }

  const raw = crypto.randomBytes(TOKEN_BYTES).toString('hex')
  const expires_at = new Date(Date.now() + TOKEN_TTL_MINUTES * 60 * 1000).toISOString()

  const { error } = await supabase.from('password_reset_tokens').insert({
    admin_id: user.id,
    token_hash: hashToken(raw),
    expires_at,
    ip,
    user_agent
  })
  if (error) {
    logger.error({ err: error.message }, 'password_reset insert failed')
    return { ok: false, reason: 'insert_failed' }
  }

  const link = `${env.ADMIN_DASHBOARD_URL}/reset-password?token=${raw}`
  await sendResetEmail({ to: address, link })

  await supabase.from('audit_log').insert({
    action: 'PASSWORD_RESET_REQUESTED',
    actor_id: user.id,
    metadata: { email: address }, ip, user_agent
  })
  return { ok: true }
}

async function sendResetEmail({ to, link }) {
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#0b0f1a;font-family:Inter,system-ui,Arial,sans-serif;color:#e6edf6;">
  <div style="max-width:480px;margin:32px auto;background:#131826;border:1px solid #1f2737;border-radius:12px;padding:32px;">
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:24px;">
      <div style="width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#60a5fa,#a78bfa);display:inline-block;text-align:center;line-height:36px;color:#0b0f1a;font-weight:700;">C</div>
      <div>
        <div style="font-size:16px;font-weight:600;">CheckAm</div>
        <div style="font-size:11px;letter-spacing:.15em;color:#8a93a6;text-transform:uppercase;">Admin Console</div>
      </div>
    </div>
    <h1 style="font-size:18px;font-weight:600;margin:0 0 12px;">Reset your password</h1>
    <p style="font-size:14px;line-height:1.6;color:#c4cbd9;margin:0 0 20px;">
      Someone requested a password reset for the CheckAm admin account linked to this email.
      Click the button below to set a new password. The link expires in ${TOKEN_TTL_MINUTES} minutes.
    </p>
    <p style="margin:0 0 24px;">
      <a href="${link}" style="display:inline-block;background:#60a5fa;color:#0b0f1a;font-weight:600;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px;">Reset password</a>
    </p>
    <p style="font-size:12px;color:#8a93a6;line-height:1.6;margin:0 0 8px;">If you didn't ask for this, you can safely ignore this email — your password won't change.</p>
    <p style="font-size:12px;color:#8a93a6;line-height:1.6;margin:0 0 8px;">Link not clickable? Paste this into your browser:</p>
    <p style="font-size:11px;color:#60a5fa;word-break:break-all;font-family:ui-monospace,Menlo,monospace;margin:0;">${link}</p>
    <hr style="border:none;border-top:1px solid #1f2737;margin:24px 0;">
    <p style="font-size:11px;color:#5e6678;line-height:1.6;margin:0;">CheckAm — Nigeria's housing trust platform · This is an automated message.</p>
  </div>
</body></html>`
  const text = `CheckAm — reset your password

Someone requested a password reset for your CheckAm admin account.
Use this link (expires in ${TOKEN_TTL_MINUTES} minutes):

${link}

If you didn't ask for this, you can ignore this email.`
  return email.send({ to, subject: 'Reset your CheckAm admin password', html, text })
}

async function consumeReset({ token, new_password, ip, user_agent }) {
  if (!token || !new_password || new_password.length < 12) {
    return { ok: false, reason: 'invalid_input' }
  }
  const h = hashToken(token)
  const { data: row, error } = await supabase
    .from('password_reset_tokens')
    .select('*')
    .eq('token_hash', h)
    .maybeSingle()
  if (error || !row) return { ok: false, reason: 'invalid_token' }
  if (row.used_at) return { ok: false, reason: 'token_used' }
  if (new Date(row.expires_at).getTime() < Date.now()) return { ok: false, reason: 'token_expired' }

  const password_hash = await adminAuth.hashPassword(new_password)
  const now = new Date().toISOString()

  // Mark token used + update password atomically (best-effort — Supabase JS
  // doesn't expose multi-statement tx; both updates idempotent).
  await Promise.all([
    supabase.from('password_reset_tokens').update({ used_at: now }).eq('id', row.id),
    supabase.from('admin_users').update({
      password_hash,
      failed_login_attempts: 0,
      locked_until: null
    }).eq('id', row.admin_id)
  ])

  await supabase.from('audit_log').insert({
    action: 'PASSWORD_RESET_COMPLETED',
    actor_id: row.admin_id,
    ip, user_agent
  })
  return { ok: true }
}

module.exports = { requestReset, consumeReset, hashToken, TOKEN_TTL_MINUTES }
