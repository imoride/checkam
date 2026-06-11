'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { localFeatures } = require('../../services/forensics/writing-style')

test('localFeatures detects pidgin words', () => {
  const f = localFeatures('Oya come check this property abeg')
  assert.ok(f.pidgin_words.includes('oya'))
  assert.ok(f.pidgin_words.includes('abeg'))
})

test('localFeatures detects urgency phrases', () => {
  const f = localFeatures('URGENT! Client traveling. Pay quick before tomorrow')
  assert.ok(f.urgency_phrases.includes('urgent'))
  assert.ok(f.urgency_phrases.includes('client traveling'))
  assert.ok(f.urgency_phrases.includes('pay quick'))
})

test('localFeatures detects ALL_CAPS', () => {
  assert.equal(localFeatures('HOUSE FOR RENT NOW!').capitalization, 'ALL_CAPS')
})

test('localFeatures detects emoji pattern', () => {
  const f = localFeatures('🏠 Self contain ✨ N250k 📞')
  assert.ok(f.emoji_count >= 3)
})

test('localFeatures detects excessive punctuation', () => {
  assert.equal(localFeatures('Reach me!!! Now!!').punctuation_style, 'excessive')
})

// TODO(blocked-on-credentials): analyze() invokes Claude. Covered by integration
// tests in Phase 3 once ANTHROPIC_API_KEY is set in CI.
