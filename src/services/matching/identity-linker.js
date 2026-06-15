'use strict'

// Identity linker — given the user's agent + this submission's signals + the
// candidate-finder output, decide whether any of those "other" agents are
// actually the SAME human as the user (just operating multiple accounts).
//
// When two agents share a phone, or share a high-cosine voice fingerprint, or
// share an exact handle across two different platforms, they are the same
// operator. Treat their listings as legitimate cross-platform activity — NOT
// as a re-poster relationship.
//
// Critically: if any linked agent is in the scammer voice registry, the
// whole identity collapses to KNOWN_SCAMMER. This rule cannot be a loophole.

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')

const VOICE_LINK_STRICT = 0.92            // voice alone is enough
const VOICE_LINK_COMBO = 0.85             // voice + writing-style required together
const WRITING_LINK_COMBO = 0.6            // jaccard threshold for the combo

function jaccard(a, b) {
  const A = new Set(a || [])
  const B = new Set(b || [])
  if (!A.size && !B.size) return 0
  let inter = 0
  for (const v of A) if (B.has(v)) inter++
  const union = A.size + B.size - inter
  return union > 0 ? inter / union : 0
}

// Read the user's phones, voice embedding, writing style, primary_handle so
// the collectors have something to compare against. We don't trust caller
// signals alone because the user agent might already have older phones
// recorded that aren't in this submission's signals.
async function loadUserContext(userAgentId, signals) {
  if (!userAgentId) return null
  const [{ data: agent }, { data: phones }] = await Promise.all([
    supabase.from('agents').select('primary_handle, primary_platform').eq('id', userAgentId).single(),
    supabase.from('agent_phones').select('phone_e164').eq('agent_id', userAgentId)
  ])
  // Combine recorded phones with the ones this submission just extracted.
  const phoneSet = new Set((phones || []).map((p) => p.phone_e164).filter(Boolean))
  for (const p of signals?.phone?.value || []) if (p) phoneSet.add(p)
  return {
    agent_id: userAgentId,
    primary_handle: agent?.primary_handle || null,
    primary_platform: agent?.primary_platform || null,
    phones: [...phoneSet],
    voiceEmbedding: signals?.voice?.value || null,
    writingStyle: signals?.writing_style?.value || null
  }
}

// Collector 1 — any single shared phone number → linked.
async function collectByPhone(map, userCtx) {
  if (!userCtx?.phones?.length) return
  const { data, error } = await supabase
    .from('agent_phones')
    .select('agent_id, phone_e164')
    .in('phone_e164', userCtx.phones)
    .neq('agent_id', userCtx.agent_id)
  if (error) {
    logger.warn({ err: error.message }, 'identity-linker phone lookup failed')
    return
  }
  for (const row of data || []) {
    push(map, row.agent_id, {
      signal: 'shared_phone',
      detail: row.phone_e164
    })
  }
}

// Collector 2 — voice cosine ≥ 0.92 alone is enough; voice cosine ≥ 0.85 will
//                also be passed to the combo collector for writing-style intersect.
async function collectByVoice(map, userCtx, voiceHits, threshold, signalLabel) {
  for (const hit of voiceHits) {
    if (hit.agent_id === userCtx.agent_id) continue
    if (hit.similarity < threshold) continue
    push(map, hit.agent_id, {
      signal: signalLabel,
      detail: hit.similarity.toFixed(3)
    })
  }
}

// Collector 3 — exact handle string on a DIFFERENT platform.
async function collectByHandle(map, userCtx) {
  if (!userCtx?.primary_handle || userCtx.primary_handle.startsWith('__url:')) return
  const { data, error } = await supabase
    .from('agents')
    .select('id, primary_handle, primary_platform')
    .ilike('primary_handle', userCtx.primary_handle)
    .neq('id', userCtx.agent_id)
  if (error) {
    logger.warn({ err: error.message }, 'identity-linker handle lookup failed')
    return
  }
  for (const row of data || []) {
    if (!row.primary_platform || row.primary_platform === userCtx.primary_platform) continue
    push(map, row.id, {
      signal: 'cross_platform_handle',
      detail: `${row.primary_handle}@${row.primary_platform}`
    })
  }
}

// Collector 4 — voice ≥ 0.85 AND writing-style Jaccard ≥ 0.6 → combo link.
async function collectByVoiceWritingCombo(map, userCtx, voiceHits) {
  if (!userCtx?.writingStyle) return
  const voiceCandidates = voiceHits.filter(
    (h) => h.agent_id !== userCtx.agent_id && h.similarity >= VOICE_LINK_COMBO
  )
  if (!voiceCandidates.length) return
  const ids = [...new Set(voiceCandidates.map((h) => h.agent_id))]
  const { data, error } = await supabase
    .from('writing_styles')
    .select('agent_id, style')
    .in('agent_id', ids)
  if (error) {
    logger.warn({ err: error.message }, 'identity-linker writing-style lookup failed')
    return
  }
  for (const row of data || []) {
    const sim = jaccard(userCtx.writingStyle.pidgin_words, row.style?.pidgin_words) * 0.5 +
                jaccard(userCtx.writingStyle.urgency_phrases, row.style?.urgency_phrases) * 0.5
    if (sim < WRITING_LINK_COMBO) continue
    const voiceMatch = voiceCandidates.find((h) => h.agent_id === row.agent_id)
    push(map, row.agent_id, {
      signal: 'voice_writing_combo',
      detail: `voice=${voiceMatch?.similarity?.toFixed(3)} jaccard=${sim.toFixed(3)}`
    })
  }
}

function push(map, agent_id, evidence) {
  if (!agent_id) return
  const cur = map.get(agent_id) || { agent_id, evidence: [] }
  // De-dupe: don't push the same signal twice with identical detail.
  if (!cur.evidence.some((e) => e.signal === evidence.signal && e.detail === evidence.detail)) {
    cur.evidence.push(evidence)
  }
  map.set(agent_id, cur)
}

// Voice fingerprint hits — call the property-level RPC at the combo threshold
// (0.85) once, then both the strict-voice and combo collectors filter from
// the same list. Saves a second RPC call.
async function voiceFingerprintHits(voiceEmbedding) {
  if (!Array.isArray(voiceEmbedding) || voiceEmbedding.length !== 192) return []
  const vec = `[${voiceEmbedding.join(',')}]`
  const { data, error } = await supabase.rpc('match_voice_with_submission', {
    query_embedding: vec,
    similarity_threshold: VOICE_LINK_COMBO,
    match_count: 50
  })
  if (error) {
    logger.warn({ err: error.message }, 'identity-linker voice RPC failed')
    return []
  }
  return data || []
}

// If any linked agent has voice embeddings in scammer_voice_embeddings, the
// whole identity is scammer. Re-uses match_scammer_voice with the same
// embedding the user just submitted.
async function detectScammerLink(linkedAgents, voiceEmbedding) {
  if (!linkedAgents.length || !Array.isArray(voiceEmbedding) || voiceEmbedding.length !== 192) {
    return null
  }
  const vec = `[${voiceEmbedding.join(',')}]`
  const { data, error } = await supabase.rpc('match_scammer_voice', {
    query_embedding: vec,
    similarity_threshold: 0.85,
    match_count: 1
  })
  if (error) {
    logger.warn({ err: error.message }, 'identity-linker scammer RPC failed')
    return null
  }
  const top = data?.[0]
  if (!top) return null
  return {
    is_scammer: true,
    confidence: top.similarity,
    total_reports: top.total_reports,
    total_losses: top.total_losses_naira,
    first_reported: top.first_reported
  }
}

async function findLinkedAgents({ userAgentId, signals, candidates: _candidates } = {}) {
  if (!userAgentId) {
    return { linkedAgents: [], hasScammerLink: false, scammerEvidence: null }
  }
  const userCtx = await loadUserContext(userAgentId, signals)
  if (!userCtx) {
    return { linkedAgents: [], hasScammerLink: false, scammerEvidence: null }
  }

  const voiceHits = await voiceFingerprintHits(userCtx.voiceEmbedding)
  const map = new Map()

  await Promise.allSettled([
    collectByPhone(map, userCtx),
    collectByVoice(map, userCtx, voiceHits, VOICE_LINK_STRICT, 'voice_strict'),
    collectByHandle(map, userCtx),
    collectByVoiceWritingCombo(map, userCtx, voiceHits)
  ])

  const linkedAgents = [...map.values()]

  // Pick the strongest shared phone (if any) so the verdict can surface ONE
  // number as the "matching contact" line.
  let primarySharedPhone = null
  for (const ev of linkedAgents.flatMap((a) => a.evidence)) {
    if (ev.signal === 'shared_phone') { primarySharedPhone = ev.detail; break }
  }

  const scammerEvidence = await detectScammerLink(linkedAgents, userCtx.voiceEmbedding)

  logger.info({
    userAgentId,
    linkedCount: linkedAgents.length,
    signals: linkedAgents.flatMap((a) => a.evidence.map((e) => e.signal)),
    primarySharedPhone,
    hasScammerLink: !!scammerEvidence
  }, 'identity linker linked')

  return {
    linkedAgents,
    primarySharedPhone,
    hasScammerLink: !!scammerEvidence,
    scammerEvidence
  }
}

module.exports = {
  findLinkedAgents,
  // Pure helpers exported for unit tests
  jaccard,
  VOICE_LINK_STRICT,
  VOICE_LINK_COMBO,
  WRITING_LINK_COMBO
}
