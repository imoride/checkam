'use strict'

// Unit tests for the pure helpers in identity-linker. The async collectors
// hit Supabase and are validated end-to-end via the production verification
// run documented in the plan (Tests A/B/C).
//
// What we CAN cover here:
//   - threshold constants match the locked-in plan
//   - jaccard helper behaves correctly with edge cases relevant to the
//     voice+writing-style combo
//   - the module's public surface is what callers expect

const test = require('node:test')
const assert = require('node:assert/strict')

const linker = require('../../services/matching/identity-linker')

test('VOICE_LINK_STRICT = 0.92 (matches plan)', () => {
  assert.equal(linker.VOICE_LINK_STRICT, 0.92)
})

test('VOICE_LINK_COMBO = 0.85 (matches property-level threshold)', () => {
  assert.equal(linker.VOICE_LINK_COMBO, 0.85)
})

test('WRITING_LINK_COMBO = 0.6 (matches plan)', () => {
  assert.equal(linker.WRITING_LINK_COMBO, 0.6)
})

test('threshold ordering is strict > combo (so combo collector is permissive)', () => {
  assert.ok(linker.VOICE_LINK_STRICT > linker.VOICE_LINK_COMBO,
    'strict voice threshold must be higher than combo threshold')
})

test('jaccard returns 0 when both sets empty (avoids NaN)', () => {
  assert.equal(linker.jaccard([], []), 0)
  assert.equal(linker.jaccard(null, null), 0)
})

test('jaccard returns 1 for identical sets', () => {
  assert.equal(linker.jaccard(['abeg', 'bros'], ['abeg', 'bros']), 1)
})

test('jaccard returns 0 for disjoint sets', () => {
  assert.equal(linker.jaccard(['abeg'], ['oga']), 0)
})

test('jaccard handles single overlap below combo threshold', () => {
  // ['a','b','c'] and ['c','d','e'] → 1 intersect / 5 union = 0.2 — well below 0.6
  const sim = linker.jaccard(['a', 'b', 'c'], ['c', 'd', 'e'])
  assert.ok(sim < linker.WRITING_LINK_COMBO,
    `0.2 should fall under the combo threshold; got ${sim}`)
})

test('jaccard at-or-above combo threshold for two strongly overlapping sets', () => {
  // 4 intersect / 5 union = 0.8 — above 0.6
  const sim = linker.jaccard(
    ['naija', 'sharp', 'na', 'wa', 'oga'],
    ['naija', 'sharp', 'na', 'wa', 'bros']
  )
  assert.ok(sim >= linker.WRITING_LINK_COMBO,
    `expected sim>=0.6 for 4/5 overlap; got ${sim}`)
})

test('findLinkedAgents exported as public API', () => {
  assert.equal(typeof linker.findLinkedAgents, 'function')
})

test('findLinkedAgents returns empty result when no userAgentId', async () => {
  const result = await linker.findLinkedAgents({ userAgentId: null })
  assert.deepEqual(result, {
    linkedAgents: [], hasScammerLink: false, scammerEvidence: null
  })
})
