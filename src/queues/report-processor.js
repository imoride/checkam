'use strict'

const supabase = require('../config/supabase')
const logger = require('../utils/logger')
const { hashPhone, normalizeNigerianPhone } = require('../utils/crypto')
const voice = require('../services/forensics/voice-fingerprint')
const wa = require('../services/messaging/whatsapp-send')

async function processReport(job) {
  const {
    user_phone,
    audio_url,
    audio_duration,
    audio_snr,
    scammer_phone,
    amount_lost_naira,
    property_claimed,
    area,
    description,
    screenshot_urls
  } = job.data

  const voiceResult = audio_url
    ? await voice.compute({ audioUrl: audio_url, durationSeconds: audio_duration, snr: audio_snr })
    : null

  let voice_id = null
  if (voiceResult?.value) {
    const { data, error } = await supabase
      .from('scammer_voice_embeddings')
      .insert({
        embedding: voiceResult.value,
        total_reports: 1,
        total_losses_naira: amount_lost_naira || 0,
        audio_evidence_urls: audio_url ? [audio_url] : []
      })
      .select('id').single()
    if (!error) voice_id = data.id
    else logger.error({ err: error.message }, 'failed to store scammer voice embedding')
  }

  const { error: incidentErr } = await supabase.from('scam_incidents').insert({
    reporter_phone_hash: hashPhone(user_phone),
    scammer_voice_id: voice_id,
    scammer_phone: scammer_phone ? normalizeNigerianPhone(scammer_phone) : null,
    amount_lost_naira: amount_lost_naira || 0,
    property_claimed: property_claimed || null,
    area: area || null,
    incident_date: new Date().toISOString().slice(0, 10),
    description: description || null,
    voice_evidence_url: audio_url || null,
    screenshot_evidence_urls: screenshot_urls || [],
    status: 'pending'
  })
  if (incidentErr) logger.error({ err: incidentErr.message }, 'scam_incidents insert failed')

  await wa.safeSend(
    wa.sendText,
    user_phone,
    '✅ Report saved.\n\n' +
      (voice_id
        ? "Their voice fingerprint is now in our scammer registry. Every future submission with this voice will trigger an extreme warning."
        : "Logged your report. We could not extract a voice fingerprint from this evidence, but the written details have been recorded.") +
      '\n\nThank you for protecting other Nigerians.\n\n' +
      'Reply MENU to continue.'
  )
}

module.exports = { processReport }
