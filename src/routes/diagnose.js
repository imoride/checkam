'use strict'

// Public diagnose endpoints. Read-only routes are unauthenticated and reveal
// no secrets. Write/test routes require a shared DIAGNOSE_TOKEN — without it
// set in env they refuse all calls.

const env = require('../config/env')
const supabase = require('../config/supabase')
const redis = require('../config/redis')
const session = require('../services/messaging/session')
const eventLog = require('../utils/event-log')
const wa = require('../services/messaging/whatsapp-send')
const router = require('../services/messaging/router')

const SAFE_ENV_KEYS = [
  'NODE_ENV', 'BASE_URL', 'WEBHOOK_PATH', 'PAYSTACK_WEBHOOK_PATH',
  'CLAUDE_MODEL', 'VOICE_PROVIDER',
  'ENABLE_VOICE_FINGERPRINTING', 'ENABLE_VIDEO_DOWNLOAD',
  'ENABLE_FACEBOOK_FETCH', 'ENABLE_ADMIN_DASHBOARD',
  'UNLOCK_PRICE_KOBO', 'MULTI_CANDIDATE_UNLOCK_PRICE_KOBO', 'FIND_AREA_UNLOCK_PRICE_KOBO'
]

const PRESENCE_CHECKS = [
  'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_APP_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY',
  'ANTHROPIC_API_KEY', 'PAYSTACK_SECRET_KEY', 'PAYSTACK_WEBHOOK_SECRET',
  'REDIS_URL', 'JWT_SECRET', 'ENCRYPTION_KEY', 'PHONE_HASH_SALT',
  'REPLICATE_API_TOKEN', 'RESEND_API_KEY', 'DIAGNOSE_TOKEN'
]

function checkToken(req) {
  if (!env.DIAGNOSE_TOKEN) return false
  const provided = req.headers['x-diagnose-token'] || req.body?.secret
  return provided === env.DIAGNOSE_TOKEN
}

async function plugin(fastify) {
  // ----- READ: status snapshot -----
  fastify.get('/diagnose', async () => {
    const config = {}
    for (const k of SAFE_ENV_KEYS) config[k] = env[k] ?? null

    const env_present = {}
    for (const k of PRESENCE_CHECKS) env_present[k] = !!env[k]

    const checks = {}
    try {
      const t = Date.now()
      await supabase.from('agents').select('id', { head: true, count: 'exact' }).limit(1)
      checks.supabase = { ok: true, latency_ms: Date.now() - t }
    } catch (err) { checks.supabase = { ok: false, error: err.message } }

    try {
      const t = Date.now()
      await redis.ping()
      checks.redis = { ok: true, latency_ms: Date.now() - t }
    } catch (err) { checks.redis = { ok: false, error: err.message } }

    const last_inbound = await session.lastInboundAt()
    const buf = eventLog.snapshot()

    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime_seconds: Math.round(process.uptime()),
      env_present,
      config,
      checks,
      whatsapp: {
        last_inbound_at: last_inbound,
        last_inbound_iso: last_inbound ? new Date(last_inbound).toISOString() : null,
        webhook_url: `${env.BASE_URL}${env.WEBHOOK_PATH}`
      },
      diagnose_token_set: !!env.DIAGNOSE_TOKEN,
      recent_events: buf.events,
      recent_errors: buf.errors
    }
  })

  // ----- WRITE: test outbound send -----
  // POST /diagnose/test-send  body { to, secret? }  header X-Diagnose-Token
  // Sends a hardcoded text + a list to the given number, bypassing the welcome
  // logic entirely. Proves whether WhatsApp ACCESS_TOKEN + PHONE_NUMBER_ID work.
  fastify.post('/diagnose/test-send', async (req, reply) => {
    if (!checkToken(req)) return reply.code(401).send({ error: 'unauthorized', hint: 'set DIAGNOSE_TOKEN env + send X-Diagnose-Token header or secret in body' })
    const to = String(req.body?.to || '').replace(/\D/g, '')
    if (!to) return reply.code(400).send({ error: 'to_required' })

    const results = {}

    // 1) Try a simple text send — least likely to fail.
    try {
      results.text = await wa.sendText(to, '✅ CheckAm diagnostic ping. If you see this, the WhatsApp ACCESS_TOKEN is working.')
    } catch (err) {
      results.text = { error: err.message }
      eventLog.pushError(err, { type: 'test_send_text', to: to.slice(-4) })
    }

    // 2) Try the interactive welcome list — most likely culprit for #131009.
    try {
      results.list = await router.sendWelcome(to)
    } catch (err) {
      results.list = { error: err.message }
      eventLog.pushError(err, { type: 'test_send_list', to: to.slice(-4) })
    }

    return { ok: true, to_last4: to.slice(-4), results }
  })

  // ----- WRITE: simulate an inbound webhook -----
  // POST /diagnose/replay-webhook  body { from, text, secret? }
  // Bypasses HMAC. Calls router.dispatch with a synthesized text message.
  // Proves whether the dispatch + welcome works END-TO-END given a known input.
  fastify.post('/diagnose/replay-webhook', async (req, reply) => {
    if (!checkToken(req)) return reply.code(401).send({ error: 'unauthorized' })
    const from = String(req.body?.from || '').replace(/\D/g, '')
    const text = String(req.body?.text || 'hi')
    if (!from) return reply.code(400).send({ error: 'from_required' })

    try {
      await router.dispatch({
        wa_id: from,
        message: {
          from,
          id: `diagnose-${Date.now()}`,
          type: 'text',
          text: { body: text }
        }
      })
      eventLog.pushEvent({ type: 'replay_dispatched', from_last4: from.slice(-4), text })
      return { ok: true, from_last4: from.slice(-4) }
    } catch (err) {
      eventLog.pushError(err, { type: 'replay_dispatch', from_last4: from.slice(-4) })
      return reply.code(500).send({ error: 'dispatch_failed', message: err.message })
    }
  })

  // ----- WRITE: rotate diagnose token (one-shot, for paranoid cleanup) -----
  // GET /diagnose/clear-buffer  header X-Diagnose-Token
  fastify.get('/diagnose/clear-buffer', async (req, reply) => {
    if (!checkToken(req)) return reply.code(401).send({ error: 'unauthorized' })
    const buf = eventLog.snapshot()
    eventLog.snapshot.events && (eventLog.snapshot.events.length = 0)
    return { ok: true, cleared: { events: buf.events.length, errors: buf.errors.length } }
  })
}

module.exports = plugin
