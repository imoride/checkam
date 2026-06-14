'use strict'

const phone = require('./phone-extractor')
const image = require('./image-fingerprint')
const voice = require('./voice-fingerprint')
const audio = require('./audio-fingerprint')
const writing = require('./writing-style')
const videographer = require('./videographer-style')
const environmental = require('./environmental-clues')
const posting = require('./posting-metadata')
const account = require('./account-metadata')
const network = require('./network-graph')
const logger = require('../../utils/logger')

async function runAll(input = {}) {
  // CRITICAL: when a video URL is submitted, the visual evidence arrives in
  // input.videoFrames, NOT input.images. Image-fingerprint and environmental
  // extractors must see both so they actually produce signals on Reels/TikToks.
  const allVisuals = [...(input.images || []), ...(input.videoFrames || [])]

  const tasks = [
    ['phone',                phone.extract({ text: input.text, images: input.images, videoFrames: input.videoFrames })],
    ['image_fingerprint',    image.compute(allVisuals)],
    ['voice',                voice.compute({ audioUrl: input.audioUrl, audioBytes: input.audioBytes, durationSeconds: input.audioDuration, snr: input.audioSnr })],
    ['audio_fingerprint',    audio.compute({ audioBytes: input.audioBytes, durationSeconds: input.audioDuration })],
    ['writing_style',        writing.analyze(input.text)],
    ['videographer_style',   videographer.analyze({ frames: input.videoFrames, metadata: input.video })],
    ['environmental_clues',  environmental.extract(allVisuals)],
    ['posting_metadata',     posting.extract({ url: input.url, postedAt: input.postedAt, platformMeta: input.platformMeta })],
    ['account_metadata',     account.extract({ handle: input.handle, platform: input.platform, account: input.account })]
  ]

  const settled = await Promise.allSettled(tasks.map(([, p]) => p))
  const out = {}
  settled.forEach((res, i) => {
    const key = tasks[i][0]
    if (res.status === 'fulfilled') out[key] = res.value
    else out[key] = { signal_type: key, value: null, confidence: 0, error: res.reason?.message }
  })

  const phones = out.phone?.value || []
  out.network_graph = await network.extract({
    phones,
    handle: input.handle,
    platform: input.platform
  }).catch((err) => ({ signal_type: 'network_graph', value: null, confidence: 0, error: err.message }))

  // Per-extractor summary so the dashboard's "0 image fingerprints" mystery
  // can be diagnosed from Render logs without re-running anything.
  logger.info({
    phones_found: phones.length,
    image_fps: (out.image_fingerprint?.value || []).length,
    voice_dim: Array.isArray(out.voice?.value) ? out.voice.value.length : 0,
    voice_note: out.voice?.note || out.voice?.error || null,
    audio_algo: out.audio_fingerprint?.value?.algorithm || null,
    writing_conf: out.writing_style?.confidence,
    videographer_conf: out.videographer_style?.confidence,
    environmental_conf: out.environmental_clues?.confidence,
    account_conf: out.account_metadata?.confidence,
    posting_conf: out.posting_metadata?.confidence,
    network_conf: out.network_graph?.confidence,
    visuals_count: allVisuals.length
  }, 'forensics signals summary')

  return out
}

module.exports = { runAll }
