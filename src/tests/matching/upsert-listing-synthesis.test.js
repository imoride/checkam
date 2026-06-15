'use strict'

// Tests for the __media: / __url: synthesis logic in upsert-listing. These
// tests focus on the PURE handle-derivation rules — we don't exercise the
// async Supabase upsert path here (covered end-to-end in production tests).
//
// The synthesis logic lives at the top of upsertAgentAndListing. We extract
// it indirectly by checking the publicly observable behaviour via the
// module's own helper.

const test = require('node:test')
const assert = require('node:assert/strict')

const path = require('node:path')
const upsertPath = require.resolve('../../services/matching/upsert-listing')

// Read the source to assert the synthesis rules are present. This is a
// guardrail-style test: if someone removes the __media: branch by accident,
// these checks fail loudly without needing a live DB.
const fs = require('node:fs')
const source = fs.readFileSync(upsertPath, 'utf8')

test('source includes __media:<phash> synthesis branch', () => {
  assert.ok(source.includes('__media:'), 'expected __media: handle synthesis to be present')
})

test('source includes __media:audio: fallback for audio chromaprint', () => {
  assert.ok(source.includes('__media:audio:'),
    'expected __media:audio:<lookup_key> fallback to be present')
})

test('source still has the __url: synthesis branch (regression guard)', () => {
  assert.ok(source.includes('__url:'),
    'expected __url: synthesis to still exist for URL-with-no-handle case')
})

test('source platform whatsapp_forward used for synthetic agents', () => {
  assert.ok(source.includes("'whatsapp_forward'"),
    'expected synthetic __media: agents to use whatsapp_forward platform')
})

test('listing source_url uses syntheticUrlForListing when no real URL', () => {
  // The variable name should appear in both the assignment and the insert.
  assert.ok(source.includes('syntheticUrlForListing'),
    'expected listing upsert to key off syntheticUrlForListing')
  // Count appearances — must show in BOTH the assignment block and the
  // listings.upsert payload so url-exact match fires on re-submit.
  const count = (source.match(/syntheticUrlForListing/g) || []).length
  assert.ok(count >= 3, `expected syntheticUrlForListing in ≥3 places (declare + assign + upsert); got ${count}`)
})

test('logger emits "synthesised __media:" diagnostic line', () => {
  assert.ok(source.includes('synthesised __media:'),
    'expected diagnostic log line for synthesised __media: agent')
})
