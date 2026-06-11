'use strict'

const { callVision, safeJson } = require('../ai/vision')

// Visible identifiers in property photos that survive cropping and re-uploading:
// fence patterns, distinctive trees, signage, electrical pole numbers, road markings.
async function extract(images = []) {
  const sample = images.slice(0, 4)
  if (sample.length === 0) {
    return { signal_type: 'environmental_clues', value: null, confidence: 0 }
  }

  const text = await callVision({
    prompt:
      'Look at these property images. List durable environmental identifiers ' +
      'that would let us match the SAME physical location across re-postings. ' +
      'Return JSON only:\n' +
      '{\n' +
      '  "visible_signage": [],\n' +
      '  "fence_or_gate_style": "",\n' +
      '  "distinctive_landmarks": [],\n' +
      '  "house_color_palette": [],\n' +
      '  "roof_type": "",\n' +
      '  "estimated_neighborhood_density": "low|medium|high",\n' +
      '  "fingerprint_summary": "one sentence"\n' +
      '}',
    images: sample,
    max_tokens: 500
  })

  const value = safeJson(text)
  return {
    signal_type: 'environmental_clues',
    value,
    confidence: value ? 80 : 0
  }
}

module.exports = { extract }
