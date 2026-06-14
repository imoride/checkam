'use strict'

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')
const { normaliseUrl } = require('./url-normalise')

// Weights from forensic-spec-v3 / api-flows §6.1
const WEIGHTS = {
  url_exact: 100,
  phone: 50,
  image_fingerprint: 40,
  voice: 20,
  videographer_style: 15,
  writing_style: 10,
  environmental_clues: 5,
  posting_metadata: 5,
  account_metadata: 5,
  network_graph: 5
}

// Pure scoring helper used by tests.
function addScore(map, agent_id, points, signal) {
  if (!agent_id) return
  const cur = map.get(agent_id) || { score: 0, matching_signals: {} }
  cur.score += points
  cur.matching_signals[signal] = (cur.matching_signals[signal] || 0) + points
  map.set(agent_id, cur)
}

// Cheapest, most-decisive match: if THIS exact URL already exists in listings,
// the agent that owns it gets a full-confidence score. Catches re-posts of the
// same listing instantly without needing image / voice extraction at all.
async function urlExactMatch(map, rawUrl) {
  const url = normaliseUrl(rawUrl)
  if (!url) return
  const { data, error } = await supabase
    .from('listings')
    .select('agent_id, id')
    .eq('source_url', url)
    .not('agent_id', 'is', null)
    .limit(5)
  if (error) {
    logger.warn({ err: error.message, url }, 'urlExactMatch query failed')
    return
  }
  if (!data?.length) return
  for (const row of data) addScore(map, row.agent_id, WEIGHTS.url_exact, 'url_exact')
}

async function phoneMatches(map, phones) {
  if (!phones?.length) return
  const { data, error } = await supabase
    .from('agent_phones')
    .select('agent_id, phone_e164')
    .in('phone_e164', phones)
  if (error || !data) return
  for (const row of data) addScore(map, row.agent_id, WEIGHTS.phone, 'phone')
}

async function imageMatches(map, fingerprints) {
  if (!fingerprints?.length) return
  for (const fp of fingerprints) {
    const { data, error } = await supabase.rpc('match_image_phash', {
      query_phash: fp.phash,
      max_distance: 10,
      match_count: 20
    })
    if (error || !data) continue
    for (const row of data) {
      const score = Math.round(WEIGHTS.image_fingerprint * (1 - row.distance / 10))
      addScore(map, row.agent_id, score, 'image_fingerprint')
    }
  }
}

async function voiceMatches(map, embedding) {
  if (!embedding) return
  const vec = `[${embedding.join(',')}]`
  const { data, error } = await supabase.rpc('match_voice_embeddings', {
    query_embedding: vec,
    similarity_threshold: 0.75,
    match_count: 10
  })
  if (error || !data) return
  for (const row of data) {
    const score = Math.round(WEIGHTS.voice * row.similarity)
    addScore(map, row.agent_id, score, 'voice')
  }
}

async function styleMatches(map, style) {
  if (!style) return
  // Simple Jaccard over pidgin + urgency lists vs cached writing_styles.
  // Cheap server-side approximation; refined in Phase 3.
  const { data, error } = await supabase
    .from('writing_styles')
    .select('agent_id, style')
    .not('agent_id', 'is', null)
    .limit(500)
  if (error || !data) return
  for (const row of data) {
    const sim = jaccard(style.pidgin_words, row.style?.pidgin_words) * 0.5 +
                jaccard(style.urgency_phrases, row.style?.urgency_phrases) * 0.5
    if (sim > 0.4) {
      addScore(map, row.agent_id, Math.round(WEIGHTS.writing_style * sim), 'writing_style')
    }
  }
}

async function networkMatches(map, networkValue) {
  for (const agent_id of networkValue?.matched_agent_ids || []) {
    addScore(map, agent_id, WEIGHTS.network_graph, 'network_graph')
  }
}

function jaccard(a, b) {
  const A = new Set(a || [])
  const B = new Set(b || [])
  if (!A.size && !B.size) return 0
  let inter = 0
  for (const v of A) if (B.has(v)) inter++
  return inter / (A.size + B.size - inter)
}

async function findMatches(signals, ctx = {}) {
  const map = new Map()

  await Promise.allSettled([
    urlExactMatch(map, ctx.url || signals.posting_metadata?.value?.source_url),
    phoneMatches(map, signals.phone?.value),
    imageMatches(map, signals.image_fingerprint?.value),
    voiceMatches(map, signals.voice?.value),
    styleMatches(map, signals.writing_style?.value),
    networkMatches(map, signals.network_graph?.value)
  ]).catch((err) => logger.error({ err: err.message }, 'matching parallel error'))

  // Cap per-agent score at 100 — over-confident additions would bypass the verdict bands.
  return [...map.entries()]
    .map(([agent_id, v]) => ({
      agent_id,
      score: Math.min(100, v.score),
      matching_signals: v.matching_signals
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
}

module.exports = { findMatches, WEIGHTS, addScore, jaccard }
