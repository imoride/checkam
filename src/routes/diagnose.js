'use strict'

// Public diagnose endpoint — no secrets revealed, just confirms env bindings
// and a heartbeat for the last inbound WhatsApp message. Helps debug
// "service is live but bot doesn't reply" without needing log access.

const env = require('../config/env')
const supabase = require('../config/supabase')
const redis = require('../config/redis')
const session = require('../services/messaging/session')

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
  'REPLICATE_API_TOKEN'
]

async function plugin(fastify) {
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
      }
    }
  })
}

module.exports = plugin
