'use strict'

const env = require('../../config/env')
const logger = require('../../utils/logger')

let resendClient = null
function client() {
  if (resendClient) return resendClient
  if (!env.RESEND_API_KEY) return null
  const { Resend } = require('resend')
  resendClient = new Resend(env.RESEND_API_KEY)
  return resendClient
}

async function send({ to, subject, html, text }) {
  const r = client()
  if (!r) {
    logger.warn({ to, subject }, 'RESEND_API_KEY not set — email NOT sent (logged only)')
    return { ok: false, reason: 'no_api_key' }
  }
  try {
    const res = await r.emails.send({
      from: env.ADMIN_RESET_EMAIL_FROM,
      to: [to],
      subject,
      html,
      text
    })
    if (res.error) {
      logger.error({ err: res.error, to }, 'resend send failed')
      return { ok: false, reason: res.error.message }
    }
    logger.info({ to, id: res.data?.id }, 'email sent')
    return { ok: true, id: res.data?.id }
  } catch (err) {
    logger.error({ err: err.message, to }, 'resend exception')
    return { ok: false, reason: err.message }
  }
}

module.exports = { send }
