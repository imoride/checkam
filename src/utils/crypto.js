'use strict'

const crypto = require('crypto')
const env = require('../config/env')

function hashPhone(phone) {
  return crypto
    .createHash('sha256')
    .update(String(phone) + env.PHONE_HASH_SALT)
    .digest('hex')
}

function normalizeNigerianPhone(phone) {
  let cleaned = String(phone).replace(/\s+/g, '').replace(/[^\d+]/g, '')
  if (cleaned.startsWith('00')) cleaned = '+' + cleaned.slice(2)
  if (cleaned.startsWith('0')) cleaned = '+234' + cleaned.slice(1)
  if (cleaned.startsWith('234')) cleaned = '+' + cleaned
  if (!cleaned.startsWith('+')) cleaned = '+' + cleaned
  return cleaned
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

module.exports = { hashPhone, normalizeNigerianPhone, timingSafeEqualHex }
