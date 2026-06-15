'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { addScore, jaccard, WEIGHTS } = require('../../services/matching/candidate-finder')

test('addScore accumulates per agent', () => {
  const m = new Map()
  addScore(m, 'agent-1', 50, 'phone')
  addScore(m, 'agent-1', 40, 'image_fingerprint')
  addScore(m, 'agent-2', 20, 'voice')
  assert.equal(m.get('agent-1').score, 90)
  assert.equal(m.get('agent-1').matching_signals.phone, 50)
  assert.equal(m.get('agent-1').matching_signals.image_fingerprint, 40)
  assert.equal(m.get('agent-2').score, 20)
})

test('addScore ignores null agent_id', () => {
  const m = new Map()
  addScore(m, null, 50, 'phone')
  assert.equal(m.size, 0)
})

test('weight contract matches CheckAm master forensic logic', () => {
  // Master-spec weights (set in commit 25 "align match weights").
  assert.equal(WEIGHTS.url_exact, 100)
  assert.equal(WEIGHTS.phone, 30)
  assert.equal(WEIGHTS.voice, 25)
  assert.equal(WEIGHTS.image_fingerprint, 20)
  assert.equal(WEIGHTS.audio_fingerprint, 20)
  assert.equal(WEIGHTS.handle_exact, 15)
  assert.equal(WEIGHTS.videographer_style, 10)
  assert.equal(WEIGHTS.writing_style, 10)
  assert.equal(WEIGHTS.environmental_clues, 10)
  assert.equal(WEIGHTS.posting_metadata, 5)
  assert.equal(WEIGHTS.network_graph, 5)
})

test('jaccard returns 1 for identical sets', () => {
  assert.equal(jaccard(['a', 'b'], ['a', 'b']), 1)
})

test('jaccard returns 0 for disjoint sets', () => {
  assert.equal(jaccard(['a'], ['b']), 0)
})

test('jaccard returns 0 for two empty inputs', () => {
  assert.equal(jaccard([], []), 0)
  assert.equal(jaccard(null, null), 0)
})

test('jaccard handles partial overlap', () => {
  // {a,b,c} vs {b,c,d}: |∩|=2, |∪|=4 → 0.5
  assert.equal(jaccard(['a', 'b', 'c'], ['b', 'c', 'd']), 0.5)
})
