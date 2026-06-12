'use strict'

const redis = require('../../config/redis')
const logger = require('../../utils/logger')

const TTL_SECONDS = 60 * 30 // 30 min conversational state

function key(wa_id) {
  return `checkam:session:${wa_id}`
}

// All session reads tolerate Redis being unavailable — the welcome flow MUST
// still send even if conversational state can't be persisted.
async function get(wa_id) {
  try {
    const raw = await redis.get(key(wa_id))
    if (!raw) return null
    try { return JSON.parse(raw) } catch { return null }
  } catch (err) {
    logger.warn({ err: err.message, wa_id }, 'session get failed — treating as no state')
    return null
  }
}

async function set(wa_id, state) {
  try {
    await redis.set(key(wa_id), JSON.stringify(state), 'EX', TTL_SECONDS)
  } catch (err) {
    logger.warn({ err: err.message, wa_id }, 'session set failed — state not persisted')
  }
}

async function patch(wa_id, partial) {
  const cur = (await get(wa_id)) || {}
  const next = { ...cur, ...partial, updated_at: Date.now() }
  await set(wa_id, next)
  return next
}

async function clear(wa_id) {
  try { await redis.del(key(wa_id)) }
  catch (err) { logger.warn({ err: err.message, wa_id }, 'session clear failed') }
}

// Track the last inbound webhook timestamp for /diagnose visibility.
async function markInbound(wa_id) {
  try { await redis.set('checkam:last_inbound_at', String(Date.now()), 'EX', 24 * 3600) }
  catch { /* non-fatal */ }
}

async function lastInboundAt() {
  try { const v = await redis.get('checkam:last_inbound_at'); return v ? Number(v) : null }
  catch { return null }
}

module.exports = { get, set, patch, clear, markInbound, lastInboundAt }
