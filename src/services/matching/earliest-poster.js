'use strict'

// Property-level earliest-poster lookup.
//
// The master forensic logic asks: "For THIS specific property, who posted it
// first?" not "Which agent has been on CheckAm longest?"
//
// We gather every prior fingerprint that matches this submission's property
// (image pHash, voice embedding, audio chromaprint, URL exact) and pick the
// agent whose earliest matching submission predates all others.

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')
const { normaliseUrl } = require('./url-normalise')

const IMAGE_DISTANCE_THRESHOLD = 10
const VOICE_SIM_THRESHOLD = 0.85
const MAX_HITS_PER_SIGNAL = 50

// Collect all property-matching fingerprints; return list of
//   { agent_id, submission_id, listing_id, observed_at, signal, evidence }
async function collectPropertyHits({ url, imageFingerprints, voiceEmbedding, audioFingerprint }) {
  const hits = []

  // 1. URL exact — listings.first_seen_at is authoritative.
  const normUrl = normaliseUrl(url)
  if (normUrl) {
    const { data } = await supabase
      .from('listings')
      .select('id, agent_id, first_seen_at, source_url')
      .eq('source_url', normUrl)
      .not('agent_id', 'is', null)
    for (const row of data || []) {
      hits.push({
        agent_id: row.agent_id,
        submission_id: null,
        listing_id: row.id,
        observed_at: row.first_seen_at,
        signal: 'url_exact',
        evidence: { source_url: row.source_url }
      })
    }
  }

  // 2. Image pHash neighbours.
  for (const fp of imageFingerprints || []) {
    if (!fp?.phash) continue
    const { data, error } = await supabase.rpc('match_image_phash_with_submission', {
      query_phash: fp.phash,
      max_distance: IMAGE_DISTANCE_THRESHOLD,
      match_count: MAX_HITS_PER_SIGNAL
    })
    if (error) {
      logger.warn({ err: error.message }, 'image phash lookup failed')
      continue
    }
    for (const row of data || []) {
      if (!row.agent_id) continue
      hits.push({
        agent_id: row.agent_id,
        submission_id: row.submission_id,
        listing_id: row.listing_id,
        observed_at: row.created_at,
        signal: 'image_fingerprint',
        evidence: { distance: row.distance }
      })
    }
  }

  // 3. Voice embedding neighbours (property-level cosine ≥ 0.85, higher than the
  //    candidate matcher's 0.75 — we want high-confidence identity matches here).
  if (Array.isArray(voiceEmbedding) && voiceEmbedding.length === 192) {
    const vec = `[${voiceEmbedding.join(',')}]`
    const { data, error } = await supabase.rpc('match_voice_with_submission', {
      query_embedding: vec,
      similarity_threshold: VOICE_SIM_THRESHOLD,
      match_count: MAX_HITS_PER_SIGNAL
    })
    if (error) {
      logger.warn({ err: error.message }, 'voice match lookup failed')
    } else {
      for (const row of data || []) {
        hits.push({
          agent_id: row.agent_id,
          submission_id: row.submission_id,
          listing_id: null,
          observed_at: row.created_at,
          signal: 'voice',
          evidence: { similarity: row.similarity }
        })
      }
    }
  }

  // 4. Audio chromaprint exact key.
  const audioKey = audioFingerprint?.lookup_key
  if (audioKey) {
    const { data, error } = await supabase
      .from('forensic_signals')
      .select('agent_id, submission_id, created_at')
      .eq('signal_type', 'audio_fingerprint')
      .filter('value->>lookup_key', 'eq', audioKey)
      .not('agent_id', 'is', null)
      .limit(MAX_HITS_PER_SIGNAL)
    if (error) {
      logger.warn({ err: error.message }, 'audio chromaprint lookup failed')
    } else {
      for (const row of data || []) {
        hits.push({
          agent_id: row.agent_id,
          submission_id: row.submission_id,
          listing_id: null,
          observed_at: row.created_at,
          signal: 'audio_fingerprint',
          evidence: { lookup_key: audioKey }
        })
      }
    }
  }

  return hits
}

// Pick the earliest hit overall and surface its agent_id as the original poster.
// Also produces a per-agent earliest map so callers can decide what to show.
function rankEarliest(hits, { excludeAgentId } = {}) {
  if (!hits.length) return { earliest: null, perAgent: {} }

  const perAgent = {}
  for (const h of hits) {
    if (excludeAgentId && h.agent_id === excludeAgentId) continue
    const t = h.observed_at ? new Date(h.observed_at).getTime() : Infinity
    if (!Number.isFinite(t)) continue
    if (!perAgent[h.agent_id] || t < perAgent[h.agent_id].time) {
      perAgent[h.agent_id] = {
        agent_id: h.agent_id,
        time: t,
        observed_at: h.observed_at,
        signal: h.signal,
        submission_id: h.submission_id,
        listing_id: h.listing_id,
        evidence: h.evidence
      }
    }
  }

  const ranked = Object.values(perAgent).sort((a, b) => a.time - b.time)
  return { earliest: ranked[0] || null, perAgent }
}

// Main entrypoint. Returns:
//   {
//     earliest: { agent_id, observed_at, signal, evidence, submission_id, listing_id } | null,
//     totalHits: number,
//     uniqueAgents: number
//   }
async function findEarliestPoster({ url, signals, excludeAgentId } = {}) {
  const hits = await collectPropertyHits({
    url,
    imageFingerprints: signals?.image_fingerprint?.value || [],
    voiceEmbedding: signals?.voice?.value || null,
    audioFingerprint: signals?.audio_fingerprint?.value || null
  })
  const { earliest, perAgent } = rankEarliest(hits, { excludeAgentId })

  logger.info({
    totalHits: hits.length,
    uniqueAgents: Object.keys(perAgent).length,
    earliestAgent: earliest?.agent_id,
    earliestSignal: earliest?.signal,
    earliestObservedAt: earliest?.observed_at,
    excludeAgentId
  }, 'earliest-poster lookup')

  return {
    earliest,
    totalHits: hits.length,
    uniqueAgents: Object.keys(perAgent).length
  }
}

module.exports = { findEarliestPoster, collectPropertyHits, rankEarliest }
