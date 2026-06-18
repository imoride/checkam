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
  VERIFIED: 'VERIFIED',     // the submitted phone IS a number on the listing
  MISMATCH: 'MISMATCH',     // the listing HAS a number, but NOT the one submitted
  STOLEN: 'STOLEN_LISTING', // the media belongs to a DIFFERENT registered agent
  UNVERIFIED: 'UNVERIFIED'  // no number could be read from the listing at all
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

// Media attribution — attribute the media to whichever agent owns it. NEVER
// reads phone.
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

// Is this agent a REAL, identified owner (a scraped social handle) — as opposed
// to a synthetic self-registration key (__phone:/__media:/__url:) created from an
// unverified submission? Only a real identity may be claimed as a stolen owner.
async function isIdentifiedOwner(agentId) {
  if (!agentId) return false
  const { data, error } = await supabase
    .from('agents')
    .select('primary_handle, status')
    .eq('id', agentId)
    .maybeSingle()
  if (error || !data) return false
  const handle = String(data.primary_handle || '')
  return handle.length > 0 && !handle.startsWith('__')
}

// Orchestrator. Fresh session per request.
//
// IDENTITY comes from strong media signals (who owns this video/photo). The
// submitted phone is then CROSS-CHECKED against the REAL numbers on the listing
// (caption + bio). A phone is NEVER "verified" just because the same phone+video
// was submitted here before — that circular basis has been removed.
//
//   submitted phone IS on the listing            → VERIFIED
//   media owned by a DIFFERENT registered agent   → STOLEN_LISTING
//   listing HAS a number, but not the submitted   → MISMATCH
//   no number readable from the listing           → UNVERIFIED
async function orchestrate({ phone = null, signals = {}, url = null, ctx = {}, listingPhones = [], ownerHandle = null } = {}) {
  const session = { phone, log: [] }
  const media = mediaFingerprints(signals, url)

  const hits = await collectPropertyHits({
    url: media.url,
    imageFingerprints: media.imageFingerprints,
    voiceEmbedding: media.voiceEmbedding,
    audioFingerprint: media.audioFingerprint
  })
  const { agent: mediaOwner } = mediaAttribution(hits, session.log)

  // The REAL numbers that appear on the listing itself (caption text + profile
  // bio). This — not the DB — is what a submitted phone must match to verify.
  const listing = [...new Set((listingPhones || []).filter(Boolean))]
  const phoneOnListing = !!phone && listing.includes(phone)

  // A media match only counts as theft if the matched owner is a REAL,
  // identified party (a scraped social handle) — NOT a synthetic, unverified
  // self-registration (__phone:/__media:/__url:). Without this, the bot's own
  // prior test entries get "revealed" as the stolen owner — and it paywalls
  // your own number back to you. STOLEN must never fire on a ghost.
  const stolenOwner = (mediaOwner && await isIdentifiedOwner(mediaOwner)) ? mediaOwner : null

  let result
  if (phoneOnListing) {
    const reg = await registerNewListing(phone, media, { ...ctx, signals, url }, session.log)
    result = { verdict: VERDICT.VERIFIED, ownerAgentId: mediaOwner || reg.agent, listingId: reg.listing_id, registered: true }
  } else if (stolenOwner) {
    result = { verdict: VERDICT.STOLEN, ownerAgentId: stolenOwner }
  } else if (listing.length) {
    // Register the media under the listing's OWN number (the claimed owner) so a
    // future submission by the real owner verifies, and a thief is caught.
    const reg = await registerNewListing(listing[0], media, { ...ctx, signals, url }, session.log)
    result = { verdict: VERDICT.MISMATCH, ownerAgentId: reg.agent, listingId: reg.listing_id, registered: true }
  } else {
    const reg = await registerNewListing(phone, media, { ...ctx, signals, url }, session.log)
    result = { verdict: VERDICT.UNVERIFIED, ownerAgentId: reg.agent, listingId: reg.listing_id, registered: true }
  }

  logger.info({
    verdict: result.verdict,
    media_owner: mediaOwner || null,
    phone_on_listing: phoneOnListing,
    listing_phones: listing.length,
    hits: hits.length
  }, 'verification engine result')

  return { ...result, listingPhones: listing, ownerHandle, hits: hits.length, log: session.log }
}

module.exports = {
  orchestrate,
  // exported for unit tests
  mediaAttribution,
  registerNewListing,
  scoreOf,
  mediaFingerprints,
  VERDICT,
  CONFIDENCE_THRESHOLD
}
