'use strict'

const { anthropic, model } = require('../../config/anthropic')
const logger = require('../../utils/logger')

function toImageBlock(input) {
  // input can be a base64 string, a Buffer, or { base64, media_type }
  if (Buffer.isBuffer(input)) {
    return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: input.toString('base64') } }
  }
  if (typeof input === 'string') {
    return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: input } }
  }
  return { type: 'image', source: { type: 'base64', media_type: input.media_type || 'image/jpeg', data: input.base64 } }
}

async function callVision({ prompt, images = [], max_tokens = 800, system }) {
  const content = [{ type: 'text', text: prompt }, ...images.map(toImageBlock)]
  try {
    const res = await anthropic.messages.create({
      model,
      max_tokens,
      system,
      messages: [{ role: 'user', content }]
    })
    return res.content?.[0]?.text || ''
  } catch (err) {
    logger.error({ err: err.message }, 'vision call failed')
    return ''
  }
}

async function extractText(image) {
  // OCR-style call. Cheap prompt, returns plain text.
  const text = await callVision({
    prompt:
      'Extract ALL legible text from this image. Return ONLY the raw text, no commentary. ' +
      'Preserve phone numbers exactly as written (including +234 and 0 prefixes).',
    images: [image],
    max_tokens: 400
  })
  return text.trim()
}

function safeJson(text, fallback = null) {
  if (!text) return fallback
  // Strip code fences if Claude wrapped output.
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '')
  try { return JSON.parse(cleaned) } catch {
    // Try to grab the first {...} block.
    const m = cleaned.match(/\{[\s\S]*\}/)
    if (m) {
      try { return JSON.parse(m[0]) } catch { /* fall through */ }
    }
    return fallback
  }
}

module.exports = { callVision, extractText, safeJson }
