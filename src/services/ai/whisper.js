'use strict'

// Whisper transcription via Replicate (uses same REPLICATE_API_TOKEN as voice).
// Returns the spoken transcript so phone-extractor can regex Nigerian numbers
// out of it. Critical for catching agents who say "call me on zero eight zero..."

const env = require('../../config/env')
const logger = require('../../utils/logger')

const DEFAULT_MODEL = env.REPLICATE_WHISPER_MODEL ||
  'openai/whisper:4d50797290df275329f202e48c76360b3f22b08d28c196cbc54600319435f8d2'

async function transcribe(audioUrl) {
  if (!env.REPLICATE_API_TOKEN) {
    logger.warn('whisper transcription skipped — REPLICATE_API_TOKEN not set')
    return null
  }
  if (!audioUrl) return null

  try {
    const res = await fetch('https://api.replicate.com/v1/predictions', {
      method: 'POST',
      headers: {
        Authorization: `Token ${env.REPLICATE_API_TOKEN}`,
        'Content-Type': 'application/json',
        Prefer: 'wait'
      },
      body: JSON.stringify({
        version: DEFAULT_MODEL.split(':')[1] || DEFAULT_MODEL,
        input: { audio: audioUrl, model: 'base', language: 'en', translate: false }
      })
    })
    if (!res.ok) {
      logger.warn({ status: res.status }, 'whisper request failed')
      return null
    }
    const data = await res.json()
    if (data?.status === 'failed') {
      logger.warn({ err: data.error }, 'whisper prediction failed')
      return null
    }
    // Different Whisper builds output { transcription } or { text } or { segments: [...] }.
    const out = data?.output
    if (typeof out === 'string') return out
    if (out?.transcription) return out.transcription
    if (out?.text) return out.text
    if (Array.isArray(out?.segments)) return out.segments.map((s) => s.text).join(' ')
    return null
  } catch (err) {
    logger.error({ err: err.message }, 'whisper transcribe threw')
    return null
  }
}

module.exports = { transcribe }
