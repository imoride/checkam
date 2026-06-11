'use strict'

const voiceProvider = require('../ai/voice-provider')
const logger = require('../../utils/logger')

// Heuristics — real VAD lives in ffmpeg pipeline (Phase 3 media pipeline).
// For now we trust the caller's pre-checks: { audio_url, duration_seconds, snr }.
async function compute({ audioUrl, durationSeconds, snr } = {}) {
  if (!audioUrl) {
    return { signal_type: 'voice', value: null, confidence: 0, note: 'no audio provided' }
  }
  if (durationSeconds != null && durationSeconds < 2) {
    return { signal_type: 'voice', value: null, confidence: 0, note: 'voice too short (<2s)' }
  }

  try {
    const embedding = await voiceProvider.embed(audioUrl)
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
