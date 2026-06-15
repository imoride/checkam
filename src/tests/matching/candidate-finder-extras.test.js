'use strict'

// Pure-helper tests for the new matchers + the network-graph noise floor.
// Async DB-touching paths are covered end-to-end via the production verification
// section of the plan file.

const test = require('node:test')
const assert = require('node:assert/strict')

const { jaccard, WEIGHTS } = require('../../services/matching/candidate-finder')
const network = require('../../services/forensics/network-graph')

test('jaccard returns 1 for identical token sets', () => {
  assert.equal(jaccard(['steady', 'pan', 'wide'], ['steady', 'pan', 'wide']), 1)
})

test('jaccard returns 0 for disjoint sets', () => {
  assert.equal(jaccard(['steady'], ['shaky']), 0)
})

test('jaccard returns 0 for both empty (no NaN leak)', () => {
  assert.equal(jaccard([], []), 0)
  assert.equal(jaccard(null, null), 0)
})

test('jaccard above-threshold tokens (videographer scoring)', () => {
  // ['steady','pan','wide','gimbal'] vs ['steady','pan','wide','tripod']
  // 3 intersect / 5 union = 0.6 — would yield videographer score 6/10
  const sim = jaccard(['steady', 'pan', 'wide', 'gimbal'], ['steady', 'pan', 'wide', 'tripod'])
  assert.ok(sim >= 0.4, `expected sim>=0.4 (threshold); got ${sim}`)
  const points = Math.round(WEIGHTS.videographer_style * sim)
  assert.ok(points >= 4, `expected >=4 points for sim 0.6; got ${points}`)
})

test('jaccard below-threshold tokens are filtered (no false-positive)', () => {
  // ['steady','pan'] vs ['shaky','tilt','tripod','close','wide','tight'] → 0/8 = 0
  const sim = jaccard(['steady', 'pan'], ['shaky', 'tilt', 'tripod', 'close', 'wide', 'tight'])
  assert.ok(sim < 0.4, `expected sim<0.4 below threshold; got ${sim}`)
})

test('WEIGHTS — videographer 10, environmental 10, posting 5 (master spec)', () => {
  assert.equal(WEIGHTS.videographer_style, 10)
  assert.equal(WEIGHTS.environmental_clues, 10)
  assert.equal(WEIGHTS.posting_metadata, 5)
})

test('network_graph returns value=null + confidence 0 when no phones match', async () => {
  // No phones → matched_agents empty → noise floor 0.
  const out = await network.extract({ phones: [], handle: null, platform: null })
  assert.equal(out.confidence, 0)
  assert.equal(out.value, null)
})

test('network_graph still returns value=null when phones exist but DB miss', async () => {
  // Calls supabase with phones that obviously have no matches — Supabase
  // client is unconfigured in test env, query errors gracefully → confidence 0.
  const out = await network.extract({ phones: ['+2348000000000'] })
  assert.equal(out.confidence, 0)
  assert.equal(out.value, null)
})
