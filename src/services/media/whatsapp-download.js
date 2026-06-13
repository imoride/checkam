'use strict'

const env = require('../../config/env')
const logger = require('../../utils/logger')

const GRAPH_VERSION = 'v21.0'

async function getMediaUrl(mediaId) {
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${mediaId}`, {
    headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` }
  })
  if (!res.ok) throw new Error(`media metadata ${res.status}: ${await res.text()}`)
  const { url } = await res.json()
  return url
}

async function downloadMedia(mediaId) {
  const url = await getMediaUrl(mediaId)
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` }
  })
  if (!res.ok) throw new Error(`media download ${res.status}`)
  const arrayBuf = await res.arrayBuffer()
  const buffer = Buffer.from(arrayBuf)
  const mime = res.headers.get('content-type') || 'application/octet-stream'
  logger.info({ mediaId, bytes: buffer.length, mime }, 'wa media downloaded')
  return { buffer, mime }
}

module.exports = { downloadMedia, getMediaUrl }
