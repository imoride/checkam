'use strict'

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')
const { normaliseUrl } = require('./url-normalise')

// Weights from CheckAm master forensic logic. Total max = 130 before url_exact.
// Verdict thresholds: >=95 CONFIRMED, 60-94 LIKELY, 30-59 POSSIBLE, <30 NEW.
const WEIGHTS = {
  url_exact: 100,           // exact same URL re-posted — overrides everything
  phone: 30,
  voice: 25,
  image_fingerprint: 20,
  audio_fingerprint: 20,
  handle_exact: 15,
  videographer_style: 10,
  writing_style: 10,
  environmental_clues: 10,
  posting_metadata: 5,
  network_graph: 5,
  account_metadata: 5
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
    similarity_threshold: 0.85,   // strong-signal floor — no weak voice matches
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

// Exact handle on the SAME platform → strong match. We deliberately do NOT
// match a handle across platforms here: two accounts sharing a name on IG vs
// TikTok aren't provably the same person, and counting that fabricates links.
async function handleExactMatch(map, handle, platform) {
  if (!handle || handle.startsWith('__url:')) return
  let q = supabase
    .from('agents')
    .select('id, primary_platform')
    .eq('primary_handle', handle)
    .limit(10)
  if (platform) q = q.eq('primary_platform', platform)
  const { data, error } = await q
  if (error || !data?.length) return
  for (const row of data) addScore(map, row.id, WEIGHTS.handle_exact, 'handle_exact')
}

// Chromaprint hash cross-match — same backing audio reused across listings.
async function audioFingerprintMatch(map, audioFp) {
  const key = audioFp?.lookup_key
  if (!key) return
  const { data, error } = await supabase
    .from('forensic_signals')
    .select('agent_id, value')
    .eq('signal_type', 'audio_fingerprint')
    .filter('value->>lookup_key', 'eq', key)
    .not('agent_id', 'is', null)
    .limit(20)
  if (error || !data?.length) return
  for (const row of data) {
    addScore(map, row.agent_id, WEIGHTS.audio_fingerprint, 'audio_fingerprint')
  }
}

function jaccard(a, b) {
  const A = new Set(a || [])
  const B = new Set(b || [])
  if (!A.size && !B.size) return 0
  let inter = 0
  for (const v of A) if (B.has(v)) inter++
  const union = A.size + B.size - inter
  return union > 0 ? inter / union : 0
}

// Camera-style fingerprint — distinctive_techniques + room_sequence tokens
// hashed to a set, then Jaccard against every other videographer style row.
// Scammers often reuse the same camera/lighting setup across listings.
async function videographerMatches(map, value) {
  const ai = value?.ai_analysis
  if (!ai) return
  const tokens = [
    ...(ai.distinctive_techniques || []),
    ...(ai.room_sequence || []),
    ai.camera_movement, ai.framing, ai.panning_style
  ].filter(Boolean).map((t) => String(t).toLowerCase())
  if (tokens.length < 3) return  // Not enough signal to compare confidently.

  const { data, error } = await supabase
    .from('videographer_styles')
    .select('agent_id, ai_analysis')
    .not('agent_id', 'is', null)
    .limit(500)
  if (error || !data) return
  for (const row of data) {
    let parsed = row.ai_analysis
    if (typeof parsed === 'string') {
      try { parsed = JSON.parse(parsed) } catch { continue }
    }
    const rowAi = parsed?.ai_analysis || parsed
    const rowTokens = [
      ...(rowAi?.distinctive_techniques || []),
      ...(rowAi?.room_sequence || []),
      rowAi?.camera_movement, rowAi?.framing, rowAi?.panning_style
    ].filter(Boolean).map((t) => String(t).toLowerCase())
    const sim = jaccard(tokens, rowTokens)
    if (sim >= 0.4) {
      addScore(map, row.agent_id, Math.round(WEIGHTS.videographer_style * sim), 'videographer_style')
    }
  }
}

// Environmental clues — same gate / fence / landmark across "different" properties.
// Caught visually by Claude Vision earlier; here we Jaccard the resulting tag sets.
async function environmentalMatches(map, value) {
  if (!value) return
  const tokens = [
    ...(value.visible_signage || []),
    ...(value.distinctive_landmarks || []),
    ...(value.house_color_palette || []),
    value.fence_or_gate_style, value.roof_type
  ].filter(Boolean).map((t) => String(t).toLowerCase())
  if (tokens.length < 3) return

  const { data, error } = await supabase
    .from('forensic_signals')
    .select('agent_id, value')
    .eq('signal_type', 'environmental_clues')
    .not('agent_id', 'is', null)
    .limit(500)
  if (error || !data) return
  for (const row of data) {
    const rowVal = row.value || {}
    const rowTokens = [
      ...(rowVal.visible_signage || []),
      ...(rowVal.distinctive_landmarks || []),
      ...(rowVal.house_color_palette || []),
      rowVal.fence_or_gate_style, rowVal.roof_type
    ].filter(Boolean).map((t) => String(t).toLowerCase())
    const sim = jaccard(tokens, rowTokens)
    if (sim >= 0.4) {
      addScore(map, row.agent_id, Math.round(WEIGHTS.environmental_clues * sim), 'environmental_clues')
    }
  }
}

// Posting-time pattern — same hour-of-day AND day-of-week as a prior agent.
// Scammers tend to schedule posts in narrow time windows.
async function postingMetadataMatches(map, value) {
  const window = value?.posting_window
  if (!window || window.hour == null || window.dow == null) return

  const { data, error } = await supabase
    .from('forensic_signals')
    .select('agent_id, value')
    .eq('signal_type', 'posting_metadata')
    .not('agent_id', 'is', null)
    .limit(500)
  if (error || !data) return
  for (const row of data) {
    const rowWindow = row.value?.posting_window
    if (!rowWindow) continue
    if (rowWindow.hour === window.hour && rowWindow.dow === window.dow) {
      addScore(map, row.agent_id, WEIGHTS.posting_metadata, 'posting_metadata')
    }
  }
}

async function findMatches(signals, ctx = {}) {
  const map = new Map()

  // STRICT MATCHING — only signals that PROVE the same listing/operator may
  // create a candidate: exact URL, exact phone, image pHash (hamming < 10),
  // voice cosine > 0.85, exact handle on the same platform, or the same backing
  // audio. Weak signals (writing style, environmental clues, posting time,
  // videographer style, network) are intentionally NOT scored here — alone they
  // fabricate matches and contaminate unrelated agents.
  await Promise.allSettled([
    urlExactMatch(map, ctx.url || signals.posting_metadata?.value?.source_url),
    phoneMatches(map, signals.phone?.value),
    imageMatches(map, signals.image_fingerprint?.value),
    voiceMatches(map, signals.voice?.value),
    audioFingerprintMatch(map, signals.audio_fingerprint?.value),
    handleExactMatch(map, ctx.handle, ctx.platform)
  ]).catch((err) => logger.error({ err: err.message }, 'matching parallel error'))

  const ranked = [...map.entries()]
    .map(([agent_id, v]) => ({
      agent_id,
      score: Math.min(130, v.score),  // Max possible without url_exact
      matching_signals: v.matching_signals
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)

  logger.info({
    candidates: ranked.length,
    top_score: ranked[0]?.score || 0,
    top_signals: ranked[0]?.matching_signals || {}
  }, 'candidate finder ranked')

  return {
    candidates: ranked,
    stats: {
      totalMatches: map.size,
      topScore: ranked[0]?.score || 0
    }
  }
}

module.exports = { findMatches, WEIGHTS, addScore, jaccard }
