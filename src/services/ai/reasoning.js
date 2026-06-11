'use strict'

const { anthropic, model } = require('../../config/anthropic')
const logger = require('../../utils/logger')
const { safeJson } = require('./vision')

// Hardens user content against prompt injection.
function sanitizeForPrompt(text) {
  if (!text) return ''
  return String(text).replace(/"""/g, '"').slice(0, 5000)
}

async function callJson({ system, prompt, max_tokens = 800 }) {
  try {
    const res = await anthropic.messages.create({
      model,
      max_tokens,
      system,
      messages: [{ role: 'user', content: prompt }]
    })
    const text = res.content?.[0]?.text || ''
    return safeJson(text)
  } catch (err) {
    logger.error({ err: err.message }, 'reasoning call failed')
    return null
  }
}

module.exports = { callJson, sanitizeForPrompt }
