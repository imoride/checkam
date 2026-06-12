'use strict'

const env = require('../../config/env')
const logger = require('../../utils/logger')
const { verifyWebhookSignature, expectedAmount } = require('../../services/payment/paystack-verify')
const { revealSubmission, revealFindSearch } = require('../../services/payment/unlock-handler')

async function plugin(fastify) {
  fastify.post(env.PAYSTACK_WEBHOOK_PATH, async (req, reply) => {
    if (env.NODE_ENV === 'production' && !verifyWebhookSignature(req)) {
      logger.warn('paystack webhook signature invalid')
      return reply.code(401).send({ error: 'invalid signature' })
    }
    reply.code(200).send({ status: 'received' })
    setImmediate(() => handle(req.body).catch((err) => logger.error({ err: err.message }, 'paystack webhook failed')))
  })
}

async function handle(event) {
  if (event?.event !== 'charge.success') return
  const data = event.data || {}
  const metadata = data.metadata || {}
  const kind = metadata.kind || 'detect'
  const expected = expectedAmount(kind)

  if (data.amount !== expected) {
    logger.error({ expected, actual: data.amount, reference: data.reference }, 'paystack amount mismatch — refusing unlock')
    // TODO: trigger refund via POST /refund
    return
  }
  if (data.status !== 'success') {
    logger.warn({ status: data.status, reference: data.reference }, 'paystack charge not success')
    return
  }

  if (kind === 'detect' || kind === 'multi') {
    await revealSubmission({
      submission_id: metadata.submission_id,
      reference: data.reference,
      user_phone: metadata.user_phone,
      amount_kobo: data.amount
    })
  } else if (kind === 'find') {
    await revealFindSearch({
      search_id: metadata.search_id,
      reference: data.reference,
      user_phone: metadata.user_phone
    })
  } else {
    logger.warn({ kind }, 'unknown paystack metadata kind')
  }
}

module.exports = plugin
