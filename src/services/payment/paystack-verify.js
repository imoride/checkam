'use strict'

const crypto = require('crypto')
const env = require('../../config/env')
const { paystack } = require('../../config/paystack')

function verifyWebhookSignature(req) {
  const signature = req.headers['x-paystack-signature']
  if (!signature) return false
  const raw = req.rawBody || JSON.stringify(req.body)
  const hash = crypto
    .createHmac('sha512', env.PAYSTACK_SECRET_KEY)
    .update(raw)
    .digest('hex')
  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(hash))
  } catch {
    return false
  }
}

async function verifyTransaction(reference) {
  const data = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`)
  return data.data
}

function expectedAmount(kind) {
  switch (kind) {
    case 'detect': return env.UNLOCK_PRICE_KOBO
    case 'multi':  return env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO
    case 'find':   return env.FIND_AREA_UNLOCK_PRICE_KOBO
    default:       return env.UNLOCK_PRICE_KOBO
  }
}

module.exports = { verifyWebhookSignature, verifyTransaction, expectedAmount }
