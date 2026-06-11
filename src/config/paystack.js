'use strict'

const env = require('./env')

const BASE = 'https://api.paystack.co'

async function paystack(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
      'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined
  })
  const json = await res.json()
  if (!res.ok || json.status === false) {
    throw new Error(`Paystack ${res.status}: ${json.message || 'unknown'}`)
  }
  return json
}

module.exports = { paystack }
