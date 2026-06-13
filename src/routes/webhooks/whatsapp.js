'use strict'

const crypto = require('crypto')
const env = require('../../config/env')
const logger = require('../../utils/logger')
const wa = require('../../services/messaging/whatsapp-send')
const router = require('../../services/messaging/router')
const eventLog = require('../../utils/event-log')

function verifySignature(req) {
  const signature = req.headers['x-hub-signature-256']
  if (!signature || !signature.startsWith('sha256=')) return false
  const raw = req.rawBody || JSON.stringify(req.body)
  const expected =
    'sha256=' +
    crypto
      .createHmac('sha256', env.WHATSAPP_APP_SECRET)
      .update(raw)
      .digest('hex')
  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expected)
    )
  } catch {
    return false
  }
}

async function plugin(fastify) {
  // GET = Meta verification handshake
  fastify.get(env.WEBHOOK_PATH, async (req, reply) => {
    const mode = req.query['hub.mode']
    const token = req.query['hub.verify_token']
    const challenge = req.query['hub.challenge']
    if (mode === 'subscribe' && token === env.WHATSAPP_VERIFY_TOKEN) {
      reply.type('text/plain').send(challenge)
      return
    }
    reply.code(403).send()
  })

  // POST = inbound events
  fastify.post(env.WEBHOOK_PATH, async (req, reply) => {
    const sigOk = verifySignature(req)
    if (env.NODE_ENV === 'production' && !sigOk) {
      logger.warn({
        provided: req.headers['x-hub-signature-256']?.slice(0, 24),
        body_bytes: (req.rawBody || '').length
      }, 'whatsapp webhook signature invalid')
      eventLog.pushError(new Error('signature_invalid'), {
        type: 'webhook',
        provided_prefix: req.headers['x-hub-signature-256']?.slice(0, 24)
      })
      return reply.code(401).send({ error: 'invalid signature' })
    }
    eventLog.pushEvent({ type: 'webhook_received', sig_ok: sigOk })

    // Ack immediately — WhatsApp requires <5s.
    reply.code(200).send({ status: 'received' })

    // Process out-of-band so we never block the ack.
    setImmediate(() => processWebhookBody(req.body).catch((err) => {
      logger.error({ err: err.message }, 'webhook processing failed')
      eventLog.pushError(err, { type: 'webhook_processing' })
    }))
  })
}

async function processWebhookBody(body) {
  const entries = body?.entry || []
  for (const entry of entries) {
    for (const change of entry.changes || []) {
      const value = change.value || {}
      const messages = value.messages || []
      for (const message of messages) {
        const wa_id = message.from
        try {
          wa.markRead(message.id).catch((err) =>
            logger.debug({ err: err.message, message_id: message.id }, 'markRead failed'))
          await router.dispatch({ wa_id, message })
        } catch (err) {
          logger.error({ err: err.message, wa_id }, 'router dispatch failed')
          await wa.safeSend(
            wa.sendText,
            wa_id,
            '⚠️ Something went wrong on our side. Please try again in 1 minute.\nReply SUPPORT if it keeps happening.'
          )
        }
      }
      // status updates (sent/delivered/read) — log only for now
      for (const status of value.statuses || []) {
        logger.debug({ status: status.status, id: status.id }, 'whatsapp status update')
      }
    }
  }
}

module.exports = plugin
