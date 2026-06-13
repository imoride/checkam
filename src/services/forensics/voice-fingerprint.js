'use strict'

const voiceProvider = require('../ai/voice-provider')
const logger = require('../../utils/logger')

async function compute({ audioUrl, audioBytes, durationSeconds, snr } = {}) {
  if (!audioUrl && !audioBytes) {
    return { signal_type: 'voice', value: null, confidence: 0, note: 'no audio provided' }
  }
  if (durationSeconds != null && durationSeconds < 2) {
    return { signal_type: 'voice', value: null, confidence: 0, note: 'voice too short (<2s)' }
  }

  try {
    let source = audioUrl
    if (!source && audioBytes) {
      source = `data:audio/ogg;base64,${Buffer.from(audioBytes).toString('base64')}`
    }

    const embedding = await voiceProvider.embed(source)
    if (!embedding) {
      return { signal_type: 'voice', value: null, confidence: 0, note: 'provider returned no embedding' }
    }
    const conf = Math.min(100, Math.round((durationSeconds || 5) * 10))
    return {
      signal_type: 'voice',
      value: embedding,
      confidence: conf,
      duration: durationSeconds || null,
      quality: snr || null
    }
  } catch (err) {
    logger.error({ err: err.message }, 'voice fingerprint failed')
    return { signal_type: 'voice', value: null, confidence: 0, error: err.message }
  }
}

module.exports = { compute }
