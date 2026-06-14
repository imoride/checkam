'use strict'

const voiceProvider = require('../ai/voice-provider')
const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')
const crypto = require('crypto')

// Replicate rejects huge base64 data URIs reliably (>5MB) and silently truncates
// some shorter ones. Uploading to Supabase Storage gives us a real HTTPS URL.
async function uploadAudio(audioBytes) {
  const key = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.ogg`
  const { error } = await supabase.storage
    .from('voice-clips')
    .upload(key, audioBytes, { contentType: 'audio/ogg', upsert: false })
  if (error) {
    logger.warn({ err: error.message }, 'voice clip upload failed')
    return null
  }
  const { data } = supabase.storage.from('voice-clips').getPublicUrl(key)
  return data?.publicUrl || null
}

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
      source = await uploadAudio(audioBytes)
      if (!source) {
        return { signal_type: 'voice', value: null, confidence: 0, note: 'audio upload failed' }
      }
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

module.exports = { compute, uploadAudio }
