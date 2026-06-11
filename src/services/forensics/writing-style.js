'use strict'

const { callJson, sanitizeForPrompt } = require('../ai/reasoning')

const NIGERIAN_PIDGIN_WORDS = [
  'oya', 'omo', 'abeg', 'sharp sharp', 'wahala', 'sabi', 'wetin', 'no shaking',
  'biko', 'asap', 'no time', 'come carry', 'come check', 'serious buyer'
]
const URGENCY_PHRASES = [
  'urgent', 'asap', 'sharp sharp', 'client traveling', 'today today',
  'first to pay', 'pay quick', 'limited slot', 'before tomorrow'
]

// Fast deterministic features — used as a fallback when Claude is unavailable
// and as a normalizer so identical authors hash identically.
function localFeatures(text) {
  const t = String(text || '')
  const lower = t.toLowerCase()
  const emojis = (t.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) || [])
  const cap =
    /^[A-Z !?.0-9]+$/.test(t) ? 'ALL_CAPS' :
    t === t.toLowerCase() ? 'lowercase' :
    /^([A-Z][a-z]+\s?)+$/.test(t) ? 'title' : 'mixed'
  const punct =
    (t.match(/[!?]{2,}/g) || []).length > 0 ? 'excessive' :
    (t.match(/[.,!?;]/g) || []).length < t.length / 200 ? 'minimal' : 'normal'
  const pidgin = NIGERIAN_PIDGIN_WORDS.filter((w) => lower.includes(w))
  const urgency = URGENCY_PHRASES.filter((w) => lower.includes(w))
  return {
    pidgin_words: pidgin,
    emoji_pattern: emojis.slice(0, 10),
    emoji_count: emojis.length,
    capitalization: cap,
    urgency_phrases: urgency,
    punctuation_style: punct
  }
}

async function analyze(text) {
  if (!text || String(text).length < 20) {
    return { signal_type: 'writing_style', value: null, confidence: 0 }
  }
  const local = localFeatures(text)

  // TODO(blocked-on-credentials): real Claude call requires ANTHROPIC_API_KEY.
  // When key is missing we still return deterministic local features.
  const safe = sanitizeForPrompt(text)
  const json = await callJson({
    system: 'You analyse Nigerian property listings to fingerprint writing style. Reply with JSON only.',
    prompt:
      'Analyse this Nigerian property listing text and return JSON with these style features:\n\n' +
      `Text: """${safe}"""\n\n` +
      'Return JSON only:\n' +
      '{\n' +
      '  "pidgin_words": [],\n' +
      '  "emoji_pattern": [],\n' +
      '  "capitalization": "ALL_CAPS|lowercase|mixed|title",\n' +
      '  "urgency_phrases": [],\n' +
      '  "common_phrases": [],\n' +
      '  "punctuation_style": "excessive|minimal|normal",\n' +
      '  "greeting": null,\n' +
      '  "signoff": null,\n' +
      '  "estimated_education_level": "informal|moderate|formal",\n' +
      '  "fingerprint_summary": "one sentence"\n' +
      '}',
    max_tokens: 600
  })

  const merged = { ...local, ...(json || {}) }
  return {
    signal_type: 'writing_style',
    value: merged,
    confidence: json ? 100 : 70 // deterministic features alone still useful
  }
}

module.exports = { analyze, localFeatures }
