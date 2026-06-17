'use strict'

// Integrity gate for the verdict path. Turns the raw media + extractor outputs
// into the small set of booleans the audit log and the hard gate use. Pure —
// no DB, no network — so it can be unit-tested directly.
//
// fetch_ok is true ONLY when real media bytes/frames/audio were actually
// obtained. A scrape that returned a 200 login wall with no media is NOT ok.

function integritySignals({ resolved = {}, signals = {} } = {}) {
  const fetch_ok = (resolved.images?.length || 0) > 0 ||
    (resolved.videoFrames?.length || 0) > 0 ||
    !!resolved.audioBytes
  return {
    fetch_ok,
    video_pHash_present: (signals.image_fingerprint?.value?.length || 0) > 0,
    audio_fp_present: !!signals.audio_fingerprint?.value,
    page_phones_extracted: (signals.phone?.value || []).length,
    page_price_extracted: signals.price?.value?.value_naira || null
  }
}

// HARD RULE: never produce a confident verdict without real media. Gate fails
// when the fetch failed OR there is no real media fingerprint at all (no image
// pHash AND no audio fingerprint). On failure the caller forces UNVERIFIED.
function gateFailed(integrity) {
  return !integrity.fetch_ok ||
    (!integrity.video_pHash_present && !integrity.audio_fp_present)
}

module.exports = { integritySignals, gateFailed }
