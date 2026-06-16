'use strict'

const supabase = require('../config/supabase')
const logger = require('../utils/logger')
const { hashPhone } = require('../utils/crypto')
const forensics = require('../services/forensics')
const scammerCheck = require('../services/matching/scammer-check')
const rentalStatusCheck = require('../services/matching/rental-status-check')
const { findMatches } = require('../services/matching/candidate-finder')
const { upsertAgentAndListing } = require('../services/matching/upsert-listing')
const { computePackage } = require('../services/forensics/rental-package')
const { findLinkedAgents } = require('../services/matching/identity-linker')
const { computeAndPersist: computeTrustScore } = require('../services/trust/trust-score')
const { generate } = require('../services/matching/verdict-generator')
const { resolveMedia } = require('../services/media/pipeline')
const wa = require('../services/messaging/whatsapp-send')

const PROGRESS_TIMEOUT_MS = 60000
const ERROR_TIMEOUT_MS = 120000

async function processSubmission(job) {
  const { user_phone, message_type, content, message_id } = job.data
  let { url } = job.data
  // The agent's phone, supplied by the user up-front in the CHECK flow. This is
  // the strongest identity signal — it tells us WHICH agent the user is looking
  // at, so we can decide if that source is the original poster (CASE A, free)
  // or a re-poster of someone else's property (CASE B, paywalled).
  const { normalizeNigerianPhone } = require('../utils/crypto')
  const agentPhone = job.data.agent_phone ? normalizeNigerianPhone(job.data.agent_phone) : null
  const user_hash = hashPhone(user_phone)
  const startedAt = Date.now()

  let progressSent = false
  let timedOut = false

  const progressTimer = setTimeout(async () => {
    progressSent = true
    await wa.safeSend(wa.sendText, user_phone,
      '⏳ Still working on your analysis. This listing has a lot of signals to check...')
      .catch(() => {})
  }, PROGRESS_TIMEOUT_MS)

  const errorTimer = setTimeout(async () => {
    timedOut = true
    await wa.safeSend(wa.sendText, user_phone,
      '⚠️ This analysis is taking longer than expected. Please try again in a minute, or send a different listing.\n\n' +
      '━━━━━━━━━━━━━━━━━━\n🔙 Reply MENU to return')
      .catch(() => {})
  }, ERROR_TIMEOUT_MS)

  try {
    // 1. Resolve all media (download URLs, WA media, extract frames/audio).
    const resolved = await resolveMedia(content || {})

    // Short URLs (vt.tiktok.com etc.) are expanded inside resolveMedia. Adopt
    // the canonical form so everything downstream (upsert, url_exact match,
    // listings.source_url) uses the same key.
    if (resolved.url && resolved.url !== url) {
      logger.info({ original: url, resolved: resolved.url }, 'adopting expanded url for downstream')
      url = resolved.url
    }

    if (timedOut) {
      logger.warn({ message_id, elapsed: Date.now() - startedAt }, 'submission timed out during media resolve')
      return { submission_id: null, verdict_type: 'TIMEOUT', confidence: 0 }
    }

    // 2. Run all 10 forensic extractors in parallel.
    const signals = await forensics.runAll({
      text: resolved.text,
      images: resolved.images,
      videoFrames: resolved.videoFrames,
      audioUrl: null,
      audioBytes: resolved.audioBytes,
      audioDuration: resolved.audioDuration,
      audioSnr: null,
      video: resolved.video,
      url,
      postedAt: resolved.postedAt,
      platformMeta: resolved.platformMeta,
      handle: resolved.handle,
      platform: resolved.platform,
      account: resolved.account
    })

    if (timedOut) {
      logger.warn({ message_id, elapsed: Date.now() - startedAt }, 'submission timed out during forensics')
      return { submission_id: null, verdict_type: 'TIMEOUT', confidence: 0 }
    }

    // 2a. Fold the user-provided agent phone into the phone signal. It feeds
    //     phoneMatches (candidate-finder), identity-linker and the listing's
    //     agent_phones — and is the key signal for the CASE A vs CASE B split.
    if (agentPhone) {
      const phones = new Set(signals.phone?.value || [])
      phones.add(agentPhone)
      signals.phone = {
        ...(signals.phone || { signal_type: 'phone' }),
        value: [...phones],
        confidence: 100,
        user_provided: agentPhone
      }
      logger.info({ agentPhone }, 'injected user-provided agent phone into signals')
    }

    // 2b. Upsert agent + listing so signals can be tagged with their IDs.
    //     Without this, the fingerprints persist with agent_id=null and the
    //     matcher's addScore() silently drops every row — the core bug that
    //     caused identical URL re-submissions to return NEW LISTING.
    //
    // When the user submits a screenshot with no URL, the OCR of the IG/TikTok
    // chrome may have recovered the agent handle (e.g. "owerriagent"). Prefer
    // that over falling through to a __media: phantom agent so handleExactMatch
    // can score against the existing agent record in DB.
    const effectiveHandle = resolved.handle || signals.screenshot_handle?.value || null
    const effectivePlatform = resolved.platform || (signals.screenshot_handle?.value ? null : null)
    const { agent_id: upsertedAgentId, listing_id: upsertedListingId } = await upsertAgentAndListing({
      handle: effectiveHandle,
      platform: effectivePlatform,
      url,
      // Forwarded videos have no WhatsApp caption — fall back to the burned-in
      // overlay text recovered by frame OCR so the listing record keeps the ad copy.
      text: resolved.text || signals.ocr?.value || null,
      price: content?.price,
      postedAt: resolved.postedAt,
      signals  // enables __media: synthesis for forwarded media with no URL
    })
    logger.info({
      submission_id_pending: true,
      handle: resolved.handle,
      platform: resolved.platform,
      url,
      upsertedAgentId,
      upsertedListingId
    }, 'upserted agent/listing for submission')

    // 3. CHECK SCAMMER DATABASE FIRST.
    const scammer = await scammerCheck.checkVoice(signals.voice?.value)

    // 4. CHECK RENTAL STATUS (returns a warning string to prepend, or null).
    const statusWarning = scammer ? null : await rentalStatusCheck.check({
      url,
      imageFingerprints: signals.image_fingerprint?.value || []
    })

    // 4a. Persist extracted price to listings.price_naira so the reveal shows it.
    if (upsertedListingId && signals.price?.value?.value_naira) {
      const { error: priceErr } = await supabase
        .from('listings')
        .update({ price_naira: signals.price.value.value_naira })
        .eq('id', upsertedListingId)
      if (priceErr) logger.warn({ err: priceErr.message }, 'listing price update failed')
      else logger.info({ price: signals.price.value }, 'persisted price to listing')
    }

    // 4b. Persist phones to agent_phones EARLY so the verdict can show them.
    //     Without this, the free preview / reveal would still say "Phone: —"
    //     because enrichAgent reads agent_phones, which only gets populated
    //     in persistSignals at step 7.
    if (upsertedAgentId && Array.isArray(signals.phone?.value) && signals.phone.value.length) {
      const phoneRows = signals.phone.value
        .filter(Boolean)
        .map((phone_e164) => ({ agent_id: upsertedAgentId, phone_e164 }))
      const { error: phoneErr } = await supabase
        .from('agent_phones')
        .upsert(phoneRows, { onConflict: 'agent_id,phone_e164', ignoreDuplicates: true })
      if (phoneErr) logger.warn({ err: phoneErr.message }, 'early agent_phones upsert failed')
      else logger.info({ count: phoneRows.length, agent_id: upsertedAgentId }, 'early phone persist ok')
    }

    // 5. Standard candidate matching.
    const matchResult = scammer ? { candidates: [], stats: { totalMatches: 0, topScore: 0 } }
      : await findMatches(signals, {
        url,
        handle: effectiveHandle,
        platform: effectivePlatform
      })
    const candidates = matchResult.candidates
    const reportStats = {
      matchingListings: matchResult.stats.totalMatches,
      uniqueAgents: matchResult.stats.totalMatches,
      phonesFound: (signals.phone?.value || []).length,
      chainDepth: matchResult.candidates.length
    }

    // 5b. Run identity linker ONCE so trust-score and verdict both reuse it.
    let linkage = { linkedAgents: [], hasScammerLink: false, scammerEvidence: null }
    if (upsertedAgentId) {
      try {
        linkage = await findLinkedAgents({ userAgentId: upsertedAgentId, signals, candidates })
      } catch (err) {
        logger.warn({ err: err.message }, 'identity linker threw in submission-processor')
      }
    }

    // 5c. Compute + persist trust score so enrichAgent (called by verdict) reads
    //     the updated value. Cheap query — single SELECT against agents/listings/phones.
    if (upsertedAgentId) {
      await computeTrustScore({ agent_id: upsertedAgentId, signals, scammer, linkage })
        .catch((err) => logger.warn({ err: err.message }, 'trust score computation failed'))
    }

    // 6. Verdict.
    const rentNaira = signals.price?.value?.value_naira || content?.price || null
    const submission = {
      price: rentNaira,
      location: signals.location?.value || null,
      // Carry the full rent + agent-fee + total-package breakdown through to the
      // verdict copy. Uses itemised fees when the listing stated them, else the
      // standard 10%+10% Nigerian estimate.
      package: signals.price?.value?.package || (rentNaira ? computePackage({ rent_naira: rentNaira }) : null)
    }
    const verdict = await generate({
      candidates,
      submission,
      scammer,
      listingId: upsertedListingId || signals.posting_metadata?.value?.listing_id || null,
      userAgentId: upsertedAgentId,
      signals,
      url,
      stats: reportStats,
      userProvidedPhone: agentPhone
    })
    if (statusWarning) verdict.message = statusWarning + verdict.message

    // 6. Persist submission record.
    const { data: row, error } = await supabase.from('submissions').insert({
      user_phone_hash: user_hash,
      message_type,
      raw_content: {
        text: resolved.text,
        url: url || null,
        imageCount: resolved.images.length,
        frameCount: resolved.videoFrames.length,
        hasAudio: !!resolved.audioBytes,
        handle: resolved.handle,
        platform: resolved.platform
      },
      source_url: url || null,
      source_platform: resolved.platform || signals.posting_metadata?.value?.platform || null,
      matched_agent_id: verdict.agents?.[0]?.agent_id || upsertedAgentId || null,
      match_confidence: verdict.confidence || 0,
      verdict_type: verdict.verdict_type,
      candidates: verdict.agents || [],
      whatsapp_message_id: message_id
    }).select('id').single()

    if (error) {
      logger.error({ err: error.message }, 'failed to persist submission')
    }
    const submission_id = row?.id

    // 7. Persist signals — TAG with upserted agent/listing IDs so future
    //    submissions can match this one via candidate-finder.
    if (submission_id) await persistSignals(submission_id, signals, {
      agent_id: upsertedAgentId,
      listing_id: upsertedListingId
    }).catch((err) =>
      logger.error({ err: err.message, submission_id }, 'persist signals failed')
    )

    // 8. Send the FREE preview verdict.
    await wa.safeSend(wa.sendText, user_phone, verdict.message)

    const elapsed = Date.now() - startedAt
    logger.info({ submission_id, verdict_type: verdict.verdict_type, elapsed }, 'submission processed')

    return { submission_id, verdict_type: verdict.verdict_type, confidence: verdict.confidence }
  } finally {
    clearTimeout(progressTimer)
    clearTimeout(errorTimer)
  }
}

async function persistSignals(submission_id, signals, ctx = {}) {
  const tasks = []
  const { agent_id = null, listing_id = null } = ctx

  for (const fp of signals.image_fingerprint?.value || []) {
    tasks.push(supabase.from('image_fingerprints').insert({
      submission_id,
      agent_id,
      listing_id,
      phash: fp.phash,
      dhash: fp.dhash,
      source_url: fp.source_url,
      width: fp.width,
      height: fp.height
    }))
  }

  if (signals.voice?.value) {
    tasks.push(supabase.from('voice_embeddings').insert({
      submission_id,
      agent_id,
      embedding: signals.voice.value,
      duration_seconds: signals.voice.duration,
      snr: signals.voice.quality
    }))
  }

  if (signals.writing_style?.value) {
    tasks.push(supabase.from('writing_styles').insert({
      submission_id,
      agent_id,
      style: signals.writing_style.value,
      fingerprint_summary: signals.writing_style.value.fingerprint_summary
    }))
  }

  if (signals.videographer_style?.value) {
    tasks.push(supabase.from('videographer_styles').insert({
      submission_id,
      agent_id,
      ai_analysis: JSON.stringify(signals.videographer_style.value.ai_analysis || ''),
      technical_metadata: signals.videographer_style.value.technical_metadata
    }))
  }

  // Phone numbers detected in the listing → link to agent for future phone matching.
  if (agent_id && Array.isArray(signals.phone?.value)) {
    for (const phone of signals.phone.value) {
      if (!phone) continue
      tasks.push(supabase.from('agent_phones').upsert(
        { agent_id, phone_e164: phone },
        { onConflict: 'agent_id,phone_e164', ignoreDuplicates: true }
      ))
    }
  }

  for (const key of ['environmental_clues', 'posting_metadata', 'account_metadata', 'network_graph', 'audio_fingerprint']) {
    const s = signals[key]
    if (s?.value) {
      tasks.push(supabase.from('forensic_signals').insert({
        submission_id,
        agent_id,                  // REQUIRED for audio_fingerprint cross-match
        signal_type: key,
        value: s.value,
        confidence: s.confidence
      }))
    }
  }

  await Promise.allSettled(tasks)
}

module.exports = { processSubmission }
