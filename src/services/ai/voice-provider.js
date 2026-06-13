'use strict'

// Voice fingerprint provider abstraction.
// Switch via env VOICE_PROVIDER. Default = replicate (cheapest at launch volume).
// Swap to 'speechbrain' or 'modal' later without touching call sites.

const env = require('../../config/env')
const logger = require('../../utils/logger')

const TARGET_DIM = 192

function dimMismatch(vec) {
  return !Array.isArray(vec) || vec.length !== TARGET_DIM
}

let unconfiguredWarned = false

async function replicateProvider(audioUrl) {
  if (!env.REPLICATE_API_TOKEN || !env.REPLICATE_VOICE_MODEL) {
    if (!unconfiguredWarned) {
      logger.error({
        REPLICATE_API_TOKEN: !!env.REPLICATE_API_TOKEN,
        REPLICATE_VOICE_MODEL: !!env.REPLICATE_VOICE_MODEL
      }, 'CRITICAL: voice provider not configured — scammer voice DB is DISABLED. Set REPLICATE_API_TOKEN + REPLICATE_VOICE_MODEL to enable.')
      unconfiguredWarned = true
    }
    return null
  }
  // Replicate "predictions" sync wait (≤60s). Returns embedding as JSON array.
  const res = await fetch('https://api.replicate.com/v1/predictions', {
    method: 'POST',
    headers: {
      Authorization: `Token ${env.REPLICATE_API_TOKEN}`,
      'Content-Type': 'application/json',
      Prefer: 'wait'
    },
    body: JSON.stringify({
      version: env.REPLICATE_VOICE_MODEL,
      input: { audio: audioUrl }
    })
  })
  if (!res.ok) {
    logger.error({ status: res.status }, 'replicate voice request failed')
    return null
  }
  const data = await res.json()
  const output = data?.output
  // Many speaker-embedding models return either a flat array or { embedding: [...] }.
  const vec = Array.isArray(output) ? output : output?.embedding
  if (dimMismatch(vec)) {
    logger.warn({ got: Array.isArray(vec) ? vec.length : typeof vec }, 'unexpected embedding shape')
    return null
  }
  return vec
}

async function speechbrainProvider(/* audioUrl */) {
  // TODO: implement once self-hosted SpeechBrain endpoint is live.
  throw new Error('speechbrain provider not yet implemented')
}

async function modalProvider(/* audioUrl */) {
  // TODO: implement once Modal endpoint is live.
  throw new Error('modal provider not yet implemented')
}

const PROVIDERS = {
  replicate: replicateProvider,
  speechbrain: speechbrainProvider,
  modal: modalProvider
}

async function embed(audioUrl) {
  const fn = PROVIDERS[env.VOICE_PROVIDER] || replicateProvider
  return fn(audioUrl)
}

module.exports = { embed, TARGET_DIM }
