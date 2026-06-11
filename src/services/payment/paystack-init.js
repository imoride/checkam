'use strict'

const env = require('../../config/env')
const { paystack } = require('../../config/paystack')

function makeReference(prefix, id) {
  return `${prefix}-${id}-${Date.now()}`
}

async function initializeUnlock({ submission_id, user_phone, amount_kobo = env.UNLOCK_PRICE_KOBO, kind = 'detect' }) {
  const reference = makeReference(`CHK-${kind.toUpperCase()}`, submission_id)
  const data = await paystack('/transaction/initialize', {
    method: 'POST',
    body: {
      email: `${user_phone}@checkam.ng`,
      amount: amount_kobo,
      reference,
      callback_url: `${env.BASE_URL}/verify-payment`,
      metadata: {
        submission_id,
        user_phone,
        kind,
        custom_fields: [
          { display_name: 'CheckAm Unlock', variable_name: 'unlock_type', value: kind }
        ]
      }
    }
  })
  return {
    payment_url: data.data.authorization_url,
    reference: data.data.reference,
    access_code: data.data.access_code
  }
}

async function initializeFindUnlock({ search_id, user_phone }) {
  const reference = makeReference('CHK-FIND', search_id)
  const data = await paystack('/transaction/initialize', {
    method: 'POST',
    body: {
      email: `${user_phone}@checkam.ng`,
      amount: env.FIND_AREA_UNLOCK_PRICE_KOBO,
      reference,
      callback_url: `${env.BASE_URL}/verify-payment`,
      metadata: { search_id, user_phone, kind: 'find' }
    }
  })
  return { payment_url: data.data.authorization_url, reference: data.data.reference }
}

module.exports = { initializeUnlock, initializeFindUnlock }
