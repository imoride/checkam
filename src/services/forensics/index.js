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

// Run every extractor in parallel. Each returns { signal_type, value, confidence }.
// Failures are captured as { signal_type, value: null, confidence: 0, error }.
async function runAll(input = {}) {
  const tasks = [
    ['phone',                phone.extract({ text: input.text, images: input.images, videoFrames: input.videoFrames })],
    ['image_fingerprint',    image.compute(input.images || [])],
    ['voice',                voice.compute({ audioUrl: input.audioUrl, durationSeconds: input.audioDuration, snr: input.audioSnr })],
    ['audio_fingerprint',    audio.compute({ audioBytes: input.audioBytes, durationSeconds: input.audioDuration })],
    ['writing_style',        writing.analyze(input.text)],
    ['videographer_style',   videographer.analyze(input.video)],
    ['environmental_clues',  environmental.extract(input.images || [])],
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

  // Network graph depends on the phones we just extracted — run after.
  const phones = out.phone?.value || []
  out.network_graph = await network.extract({
    phones,
    handle: input.handle,
    platform: input.platform
  }).catch((err) => ({ signal_type: 'network_graph', value: null, confidence: 0, error: err.message }))

  return out
}

module.exports = { runAll }
