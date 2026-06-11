'use strict'

const { callVision, safeJson } = require('../ai/vision')

// `video` = { frames: [Buffer|base64], metadata: { resolution, fps, duration, codec } }
async function analyze(video = {}) {
  const frames = (video.frames || []).slice(0, 8)
  if (frames.length < 2) {
    return { signal_type: 'videographer_style', value: null, confidence: 0 }
  }

  const text = await callVision({
    prompt:
      'Analyse this property tour video by looking at these frames in order. ' +
      'Describe the videographer style and return JSON only with keys: ' +
      'camera_movement ("steady"|"shaky"|"gimbal"), ' +
      'panning_style, room_sequence (array of strings), ' +
      'avg_shot_length_seconds, framing ("tight"|"wide"|"mixed"), ' +
      'distinctive_techniques (array), captions_overlay (bool), ' +
      'audio ("music"|"natural"|"none"), fingerprint_summary (one sentence).',
    images: frames,
    max_tokens: 800
  })

  const ai = safeJson(text) || {}
  const metadata = video.metadata || {}

  return {
    signal_type: 'videographer_style',
    value: { ai_analysis: ai, technical_metadata: metadata },
    confidence: text ? 90 : 0
  }
}

module.exports = { analyze }
