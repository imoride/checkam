'use strict'

const redis = require('../../config/redis')

const TTL_SECONDS = 60 * 30 // 30 min conversational state

function key(wa_id) {
  return `checkam:session:${wa_id}`
}

async function get(wa_id) {
  const raw = await redis.get(key(wa_id))
  if (!raw) return null
  try { return JSON.parse(raw) } catch { return null }
}

async function set(wa_id, state) {
  await redis.set(key(wa_id), JSON.stringify(state), 'EX', TTL_SECONDS)
}

async function patch(wa_id, partial) {
  const cur = (await get(wa_id)) || {}
  const next = { ...cur, ...partial, updated_at: Date.now() }
  await set(wa_id, next)
  return next
}

async function clear(wa_id) {
  await redis.del(key(wa_id))
}

module.exports = { get, set, patch, clear }
