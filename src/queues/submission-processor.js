'use strict'

const supabase = require('../config/supabase')
const logger = require('../utils/logger')
const { hashPhone } = require('../utils/crypto')
const forensics = require('../services/forensics')
const scammerCheck = require('../services/matching/scammer-check')
const { findMatches } = require('../services/matching/candidate-finder')
const { generate } = require('../services/matching/verdict-generator')
const wa = require('../services/messaging/whatsapp-send')
const { initializeUnlock } = require('../services/payment/paystack-init')
const { scheduleFollowUp } = require('./index')

async function processSubmission(job) {
  const { user_phone, message_type, content, message_id, url } = job.data
  const user_hash = hashPhone(user_phone)

  // 1. Run all 10 forensic extractors in parallel.
  const signals = await forensics.runAll({
    text: content?.text,
    images: content?.images,
    videoFrames: content?.videoFrames,
    audioUrl: content?.audioUrl,
    audioBytes: content?.audioBytes,
    audioDuration: content?.audioDuration,
    audioSnr: content?.audioSnr,
    video: content?.video,
    url,
    postedAt: content?.postedAt,
    platformMeta: content?.platformMeta,
    handle: content?.handle,
    platform: content?.platform,
    account: content?.account
  })

  // 2. CHECK SCAMMER DATABASE FIRST.
  const scammer = await scammerCheck.checkVoice(signals.voice?.value)

  // 3. Standard candidate matching (skipped if scammer hit — we still log it).
  const candidates = scammer ? [] : await findMatches(signals)

  // 4. Verdict.
  const submission = { price: content?.price }
  const verdict = await generate({
    candidates,
    submission,
    scammer,
    listingId: signals.posting_metadata?.value?.listing_id || null
  })

  // 5. Persist submission record.
  const { data: row, error } = await supabase.from('submissions').insert({
    user_phone_hash: user_hash,
    message_type,
    raw_content: content || {},
    source_url: url || null,
    source_platform: signals.posting_metadata?.value?.platform || null,
    matched_agent_id: verdict.candidates?.[0]?.agent_id || null,
    match_confidence: verdict.confidence || 0,
    verdict_type: verdict.verdict_type,
    candidates: verdict.candidates || [],
    whatsapp_message_id: message_id
  }).select('id').single()

  if (error) {
    logger.error({ err: error.message }, 'failed to persist submission')
  }
  const submission_id = row?.id

  // 6. Persist signals (best-effort, parallel).
  if (submission_id) await persistSignals(submission_id, signals).catch((err) =>
    logger.error({ err: err.message, submission_id }, 'persist signals failed')
  )

  // 7. Send verdict + payment link if required.
  await wa.safeSend(wa.sendText, user_phone, verdict.message)

  if (verdict.requires_payment && submission_id) {
    try {
      const kind = verdict.verdict_type === 'MULTI_CANDIDATE' ? 'multi' : 'detect'
      const { payment_url } = await initializeUnlock({
        submission_id,
        user_phone,
        amount_kobo: verdict.unlock_price_kobo,
        kind
      })
      await wa.safeSend(wa.sendText, user_phone, `💳 Unlock here: ${payment_url}`, { preview_url: true })
    } catch (err) {
      logger.error({ err: err.message }, 'paystack init failed')
      // TODO(blocked-on-credentials): real Paystack init requires PAYSTACK_SECRET_KEY.
    }
  }

  // 8. Schedule 24h follow-up for any paid unlock candidate flow.
  if (verdict.requires_payment && submission_id) {
    await scheduleFollowUp({ submission_id, user_phone })
  }

  return { submission_id, verdict_type: verdict.verdict_type, confidence: verdict.confidence }
}

async function persistSignals(submission_id, signals) {
  const tasks = []

  for (const fp of signals.image_fingerprint?.value || []) {
    tasks.push(supabase.from('image_fingerprints').insert({
      submission_id,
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
      embedding: signals.voice.value,
      duration_seconds: signals.voice.duration,
      snr: signals.voice.quality
    }))
  }

  if (signals.writing_style?.value) {
    tasks.push(supabase.from('writing_styles').insert({
      submission_id,
      style: signals.writing_style.value,
      fingerprint_summary: signals.writing_style.value.fingerprint_summary
    }))
  }

  if (signals.videographer_style?.value) {
    tasks.push(supabase.from('videographer_styles').insert({
      submission_id,
      ai_analysis: JSON.stringify(signals.videographer_style.value.ai_analysis || ''),
      technical_metadata: signals.videographer_style.value.technical_metadata
    }))
  }

  for (const key of ['environmental_clues', 'posting_metadata', 'account_metadata', 'network_graph', 'audio_fingerprint']) {
    const s = signals[key]
    if (s?.value) {
      tasks.push(supabase.from('forensic_signals').insert({
        submission_id,
        signal_type: key,
        value: s.value,
        confidence: s.confidence
      }))
    }
  }

  await Promise.allSettled(tasks)
}

module.exports = { processSubmission }
