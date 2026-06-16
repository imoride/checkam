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

// Lenient parser for a phone the USER typed. Trusts the user — accepts any
// common Nigerian format (with/without spaces, dashes, +234, 234, 0-prefix, or
// the bare 10 national digits) and returns a clean E.164 string, or null when
// it genuinely can't be read as a Nigerian mobile.
//   08168936164 / 8168936164 / +2348168936164 / 0816 893 6164 / +234 816 893 6164
//   → all normalise to +2348168936164
function parseUserPhone(input) {
  if (!input) return null
  let d = String(input).replace(/[^\d+]/g, '').replace(/\+/g, '')
  if (d.startsWith('00')) d = d.slice(2)              // intl 00 prefix

  let national
  if (d.length === 13 && d.startsWith('234')) national = d.slice(3)
  else if (d.length === 11 && d.startsWith('0')) national = d.slice(1)
  else if (d.length === 10) national = d
  else if (d.startsWith('234')) national = d.slice(3)
  else if (d.startsWith('0')) national = d.slice(1)
  else national = d

  // Nigerian mobile: 10 national digits, MNO prefix 70/71/80/81/90/91 etc.
  if (!/^[789][01]\d{8}$/.test(national)) return null
  return '+234' + national
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

module.exports = { hashPhone, normalizeNigerianPhone, parseUserPhone, timingSafeEqualHex }
