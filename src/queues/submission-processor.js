'use strict'

const supabase = require('../config/supabase')
const logger = require('../utils/logger')
const { hashPhone, parseUserPhone } = require('../utils/crypto')
const forensics = require('../services/forensics')
const scammerCheck = require('../services/matching/scammer-check')
const rentalStatusCheck = require('../services/matching/rental-status-check')
const { orchestrate } = require('../services/matching/verification-engine')
const { integritySignals, gateFailed } = require('../services/matching/media-gate')
const { renderVerificationVerdict, knownScammerVerdict } = require('../services/matching/verdict-generator')
const { resolveMedia } = require('../services/media/pipeline')
const wa = require('../services/messaging/whatsapp-send')

const PROGRESS_TIMEOUT_MS = 60000
const ERROR_TIMEOUT_MS = 120000

async function processSubmission(job) {
  const { user_phone, message_type, content, message_id } = job.data
  let { url } = job.data
  // The agent's phone, supplied by the user up-front. It is the IDENTITY KEY of
  // the verification engine (Layers 1 & 3 only). It is NEVER mixed into the
  // media signals used for attribution (Layer 2).
  const agentPhone = job.data.agent_phone ? parseUserPhone(job.data.agent_phone) : null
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

    // 3. SCAMMER SAFETY OVERRIDE — voice registry check runs before anything else.
    const scammer = await scammerCheck.checkVoice(signals.voice?.value)

    // 4. RENTAL STATUS warning (string to prepend, or null).
    const statusWarning = scammer ? null : await rentalStatusCheck.check({
      url,
      imageFingerprints: signals.image_fingerprint?.value || []
    })

    const submission = {
      price: signals.price?.value?.value_naira || content?.price || null,
      location: signals.location?.value || null
    }

    // ---- INTEGRITY SIGNALS (audit + hard gate) ----
    const integrity = integritySignals({ resolved, signals })

    let verdict
    let engineResult = null

    // HARD GATE (task 6): we must NEVER produce a confident verdict from media we
    // didn't really analyse. If the fetch failed, OR we have no real media
    // fingerprint at all (no image pHash AND no audio fingerprint), force
    // UNVERIFIED and do not register anything. This is the anti-hallucination
    // backstop — a failed Instagram fetch can no longer become "Verified".
    if (scammer?.is_scammer) {
      verdict = knownScammerVerdict(scammer)
    } else if (gateFailed(integrity)) {
      logger.warn({ url, ...integrity },
        'media gate failed — forcing UNVERIFIED (no real media to analyse)')
      verdict = await renderVerificationVerdict({
        type: 'UNVERIFIED', ownerAgentId: null, submittedPhone: agentPhone, submission
      })
    } else {
      // 5. VERIFICATION ENGINE. The REAL numbers on the listing itself (caption
      //    + profile bio) are what the submitted phone is cross-checked against —
      //    NOT the DB. Identity (who owns the media) is from strong signals.
      const captionPhones = signals.phone?.value || []
      const bioPhones = signals.cross_platform?.value?.phones_from_bios || []
      const listingPhones = [...new Set([...captionPhones, ...bioPhones].filter(Boolean))]
      const ownerHandle = resolved.handle || signals.screenshot_handle?.value || null

      engineResult = await orchestrate({
        phone: agentPhone,
        signals,
        url,
        listingPhones,
        ownerHandle,
        ctx: {
          handle: ownerHandle, // display only
          platform: resolved.platform || null,
          price: submission.price,
          postedAt: resolved.postedAt
        }
      })

      // 6. Render the WhatsApp verdict for the engine's decision.
      verdict = await renderVerificationVerdict({
        type: engineResult.verdict,
        ownerAgentId: engineResult.ownerAgentId,
        submittedPhone: agentPhone,
        submission,
        listingPhones: engineResult.listingPhones || [],
        ownerHandle: engineResult.ownerHandle || null
      })
    }

    if (statusWarning) verdict.message = statusWarning + verdict.message

    // AUDIT (task 5): one structured line per request, immediately before the
    // verdict is sent. Every field is a real measured value or null/false.
    logger.info({
      url: url || null,
      fetch_ok: integrity.fetch_ok,
      video_pHash_present: integrity.video_pHash_present,
      audio_fp_present: integrity.audio_fp_present,
      page_phones_extracted: integrity.page_phones_extracted,
      page_price_extracted: integrity.page_price_extracted,
      db_hits: engineResult?.hits ?? 0,
      verdict: verdict.verdict_type
    }, 'verdict audit')

    // 7. Persist the submission record (audit trail).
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
      source_platform: resolved.platform || null,
      matched_agent_id: verdict.agents?.[0]?.agent_id || engineResult?.ownerAgentId || null,
      match_confidence: verdict.confidence || 0,
      verdict_type: verdict.verdict_type,
      candidates: verdict.agents || [],
      whatsapp_message_id: message_id
    }).select('id').single()

    if (error) logger.error({ err: error.message }, 'failed to persist submission')
    const submission_id = row?.id

    // 8. ONLY on registration (UNVERIFIED) do we persist this submission's media
    //    fingerprints, tagged to the newly-registered phone-keyed agent — so a
    //    future repeat of the same (phone, media) resolves to VERIFIED.
    if (submission_id && engineResult?.registered) {
      const ctx = { agent_id: engineResult.ownerAgentId, listing_id: engineResult.listingId }
      await persistSignals(submission_id, signals, ctx).catch((err) =>
        logger.error({ err: err.message, submission_id }, 'persist signals failed'))
      if (ctx.listing_id && submission.price) {
        await supabase.from('listings').update({ price_naira: submission.price }).eq('id', ctx.listing_id)
          .then(({ error: e }) => { if (e) logger.warn({ err: e.message }, 'listing price update failed') })
      }
    }

    // 9. Send the verdict.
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

  // NOTE: caption-extracted phones are deliberately NOT written to agent_phones.
  // Only the SUBMITTED phone (the claimant) becomes an agent's owner phone, set
  // by the verification engine's Layer 3. Writing caption phones here would let a
  // phone scraped from someone else's ad become a false "owner" identity key.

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
