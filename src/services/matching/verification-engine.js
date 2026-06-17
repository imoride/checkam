'use strict'

// CheckAm verification engine.
//
// GOAL: given a user-submitted phone number and listing media, decide whether
// that phone is the legitimate owner of the listing.
//
// Three sequential layers, each a (mostly) pure function over the DB. A fresh
// `session` object is built per request — there is NO shared state between
// requests. The submitted phone is the identity key in Layers 1 and 3 ONLY;
// Layer 2 (media attribution) must NEVER read it.
//
//   L1 phoneLookup(phone, hits)  → VERIFIED | MISMATCH | NOT_FOUND
//   L2 mediaAttribution(hits)    → { agent, confidence }     (phone-free)
//   L3 registerNewListing(...)   → UNVERIFIED                (phone-keyed)
//
// Verdict flow:
//   if L1 == VERIFIED  → VERIFIED
//   if L1 == MISMATCH  → STOLEN_LISTING (owner = L2.agent)
//   if L1 == NOT_FOUND → L2; if confident → STOLEN_LISTING else register → UNVERIFIED

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')
const { collectPropertyHits, rankEarliest } = require('./earliest-poster')
const { upsertAgentAndListing } = require('./upsert-listing')

const VERDICT = {
  VERIFIED: 'VERIFIED',
  STOLEN: 'STOLEN_LISTING',
  UNVERIFIED: 'UNVERIFIED'
}

// A media-only fingerprint set. Deliberately excludes the phone — Layer 2 uses
// this and must never see the submitted number. (location / caption_text are
// carried for display only; they are NOT used as hard match keys.)
function mediaFingerprints(signals, url) {
  return {
    url: url || null,
    imageFingerprints: signals?.image_fingerprint?.value || [],
    voiceEmbedding: signals?.voice?.value || null,
    audioFingerprint: signals?.audio_fingerprint?.value || null,
    location: signals?.location?.value || null,
    caption_text: signals?.effective_text || signals?.ocr?.value || null
    // face_embedding: deferred — inert slot, see plan.
  }
}

// Coarse per-hit score for logging + the Layer-2 confidence gate. Every hit
// returned by collectPropertyHits is already past a strong threshold (image
// hamming < 10, voice cosine >= 0.85, exact url/audio), so any hit is strong.
function scoreOf(hit) {
  switch (hit.signal) {
    case 'url_exact': return 100
    case 'audio_fingerprint': return 90
    case 'voice': return Math.round((hit.evidence?.similarity || 0.85) * 100)
    case 'image_fingerprint': return Math.round((1 - (hit.evidence?.distance || 0) / 10) * 100)
    default: return 50
  }
}

const CONFIDENCE_THRESHOLD = 1 // >=1 strong, pre-thresholded hit = attributable

// Resolve a phone to the agent(s) that own it. The ONLY place a phone touches
// the agent graph as a lookup key (Layer 1).
async function resolveAgentsByPhone(phone) {
  if (!phone) return []
  const { data, error } = await supabase
    .from('agent_phones')
    .select('agent_id')
    .eq('phone_e164', phone)
    .limit(5)
  if (error || !data?.length) return []
  return [...new Set(data.map((r) => r.agent_id).filter(Boolean))]
}

// LAYER 1 — does the submitted phone own media that matches this listing?
async function phoneLookup(phone, hits, log) {
  const agentIds = await resolveAgentsByPhone(phone)
  if (!agentIds.length) {
    log.push({ layer: 1, result: 'NOT_FOUND' })
    return { verdict: 'NOT_FOUND', agent: null }
  }
  const hitAgents = new Set(hits.map((h) => h.agent_id))
  const match = agentIds.find((id) => hitAgents.has(id))
  if (match) {
    log.push({ layer: 1, result: 'VERIFIED', agent_id: match })
    return { verdict: 'VERIFIED', agent: match }
  }
  log.push({ layer: 1, result: 'MISMATCH', phone_agents: agentIds })
  return { verdict: 'MISMATCH', agent: agentIds[0] }
}

// LAYER 2 — attribute the media to whichever agent owns it. NEVER reads phone.
function mediaAttribution(hits, log) {
  for (const h of hits) {
    log.push({ layer: 2, agent_id: h.agent_id, fp_type: h.signal, score: scoreOf(h) })
  }
  const { earliest } = rankEarliest(hits)
  const confidence = hits.length ? Math.max(...hits.map(scoreOf)) : 0
  return { agent: earliest?.agent_id || null, earliest, confidence }
}

// LAYER 3 — register the submission under the SUBMITTED phone as a new owner.
async function registerNewListing(phone, media, ctx, log) {
  const { agent_id, listing_id } = await upsertAgentAndListing({
    phone, // phone-keyed identity (__phone:<e164>)
    handle: ctx.handle, // display only — never an identity key
    platform: ctx.platform,
    url: media.url,
    text: media.caption_text,
    price: ctx.price,
    postedAt: ctx.postedAt,
    signals: ctx.signals
  })

  // Record the submitted phone as this agent's owner phone so a future repeat
  // submission of the same (phone, media) resolves to VERIFIED.
  if (agent_id && phone) {
    const { error } = await supabase
      .from('agent_phones')
      .upsert({ agent_id, phone_e164: phone }, { onConflict: 'agent_id,phone_e164', ignoreDuplicates: true })
    if (error) logger.warn({ err: error.message }, 'register: agent_phones upsert failed')
  }

  log.push({ layer: 3, result: 'REGISTERED', agent_id, listing_id })
  return { verdict: VERDICT.UNVERIFIED, agent: agent_id, listing_id }
}

// Orchestrator. Fresh session per request.
async function orchestrate({ phone = null, signals = {}, url = null, ctx = {} } = {}) {
  const session = { phone, log: [] }
  const media = mediaFingerprints(signals, url)

  // Single phone-free media pass shared by Layers 1 and 2.
  const hits = await collectPropertyHits({
    url: media.url,
    imageFingerprints: media.imageFingerprints,
    voiceEmbedding: media.voiceEmbedding,
    audioFingerprint: media.audioFingerprint
  })

  const l1 = await phoneLookup(phone, hits, session.log)

  let result
  if (l1.verdict === 'VERIFIED') {
    result = { verdict: VERDICT.VERIFIED, ownerAgentId: l1.agent }
  } else if (l1.verdict === 'MISMATCH') {
    const l2 = mediaAttribution(hits, session.log)
    result = { verdict: VERDICT.STOLEN, ownerAgentId: l2.agent }
  } else {
    // NOT_FOUND
    const l2 = mediaAttribution(hits, session.log)
    if (l2.agent && l2.confidence >= CONFIDENCE_THRESHOLD) {
      result = { verdict: VERDICT.STOLEN, ownerAgentId: l2.agent }
    } else {
      const reg = await registerNewListing(phone, media, { ...ctx, signals, url }, session.log)
      result = { verdict: VERDICT.UNVERIFIED, ownerAgentId: reg.agent, listingId: reg.listing_id, registered: true }
    }
  }

  logger.info({
    verdict: result.verdict,
    layer1: l1.verdict,
    hits: hits.length,
    iterations: session.log.length
  }, 'verification engine result')

  return { ...result, hits: hits.length, log: session.log }
}

module.exports = {
  orchestrate,
  // exported for unit tests
  phoneLookup,
  mediaAttribution,
  registerNewListing,
  resolveAgentsByPhone,
  scoreOf,
  mediaFingerprints,
  VERDICT,
  CONFIDENCE_THRESHOLD
}
