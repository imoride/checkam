'use strict'

const env = require('./env')

const GRAPH_VERSION = 'v21.0'

const baseUrl = `https://graph.facebook.com/${GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}`

async function request(path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`WhatsApp API ${res.status}: ${text}`)
  }
  return res.json()
}

module.exports = { baseUrl, request, GRAPH_VERSION }
