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
const crossPlatform = require('./cross-platform-discovery')
const price = require('./price-extractor')
const { extractLocation } = require('./location-extractor')
const { transcribe } = require('../ai/whisper')
const { extractText } = require('../ai/vision')
const { extractHandleFromOCR } = require('./screenshot-handle')
const { isScraperLoginHandle } = require('../media/url-scraper')
const logger = require('../../utils/logger')

async function runAll(input = {}) {
  // CRITICAL: when a video URL is submitted, the visual evidence arrives in
  // input.videoFrames, NOT input.images. Image-fingerprint and environmental
  // extractors must see both so they actually produce signals on Reels/TikToks.
  const allVisuals = [...(input.images || []), ...(input.videoFrames || [])]

  // Upload audio once; both voice fingerprint and Whisper phone extraction
  // need a real HTTPS URL.
  let audioUrl = input.audioUrl || null
  if (!audioUrl && input.audioBytes) {
    audioUrl = await voice.uploadAudio(input.audioBytes).catch(() => null)
  }

  // Transcribe ONCE so phone-extractor + price-extractor share the result.
  let transcript = null
  if (audioUrl) {
    transcript = await transcribe(audioUrl).catch(() => null)
  }

  // OCR every visual ONCE here, then share the text with the phone, price and
  // writing extractors. Reels/TikToks burn the whole ad — rent, address, phone
  // — into the frames as overlay text with no WhatsApp caption, so this is the
  // ONLY place that text is recoverable. Doing it once avoids paying for the
  // same Vision call inside each extractor.
  let ocrText = ''
  if (allVisuals.length) {
    const ocrs = await Promise.all(allVisuals.map((v) => extractText(v).catch(() => '')))
    ocrText = ocrs.filter(Boolean).join('\n').trim()
    if (ocrText) logger.info({ chars: ocrText.length, visuals: allVisuals.length }, 'frame OCR captured caption')
  }

  // The text the agent actually wrote — typed caption merged with burned-in
  // overlay text — drives price, phone and writing-style.
  const effectiveText = [input.text, ocrText].filter(Boolean).join('\n').trim() || null

  const tasks = [
    ['phone',                phone.extract({ text: input.text, ocrText, transcript })],
    ['price',                price.extract({ text: input.text, ocrText, transcript })],
    ['image_fingerprint',    image.compute(allVisuals)],
    ['voice',                voice.compute({ audioUrl, audioBytes: input.audioBytes, durationSeconds: input.audioDuration, snr: input.audioSnr })],
    ['audio_fingerprint',    audio.compute({ audioBytes: input.audioBytes, durationSeconds: input.audioDuration })],
    ['writing_style',        writing.analyze(effectiveText)],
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

  // Expose the recovered caption so the processor can persist it as the
  // listing's text (forwarded videos have no WhatsApp caption of their own).
  out.ocr = { signal_type: 'ocr', value: ocrText || null, confidence: ocrText ? 100 : 0 }
  out.effective_text = effectiveText

  // Best-effort location string for the verdict's "Location:" line. Null when
  // nothing recognisable is present — never invented.
  const location = extractLocation(effectiveText)
  out.location = { signal_type: 'location', value: location, confidence: location ? 70 : 0 }

  // AUDIT (task 1): log every key extractor's return so we can confirm a FAILURE
  // is a real null — never a fabricated default. `null` here means "extraction
  // failed / nothing found", and the downstream media gate treats it as such.
  logger.info({
    video_pHash: (out.image_fingerprint?.value || []).length || null,   // null = no frames/image fingerprinted
    audio_fp: out.audio_fingerprint?.value?.lookup_key || null,          // null = no real audio fingerprint
    caption_phone: (out.phone?.value || []).length || null,              // null = no phone read from caption/OCR
    page_price: out.price?.value?.value_naira || null,                   // null = no price extracted
    location: out.location.value || null
  }, 'extractor returns (null = extraction failed, NOT a default)')

  // When no handle was provided (forwarded screenshot with no URL), try to
  // extract the agent's social handle from the IG/TikTok/FB chrome visible in
  // the OCR text. If found, the processor passes it to upsertAgentAndListing
  // so handleExactMatch can score against the existing agent in DB — fixing the
  // owerriagent-screenshot → NEW_LISTING regression.
  if (!input.handle && ocrText) {
    const parsed = extractHandleFromOCR(ocrText)
    // Cookie-leak guard applies to the OCR path too: never let a screenshot of a
    // logged-in page surface the scraper login account as the agent handle.
    if (parsed && isScraperLoginHandle(parsed.handle)) {
      logger.warn({ rejected: parsed.handle }, 'screenshot OCR handle rejected — scraper login account')
    } else if (parsed) {
      logger.info({ handle: parsed.handle, platform_guess: parsed.platformGuess }, 'extracted handle from screenshot OCR')
      out.screenshot_handle = { signal_type: 'screenshot_handle', value: parsed.handle, confidence: 70 }
    }
  }

  // Cross-platform discovery — fan out across IG/TikTok/X/FB for the same handle.
  // SKIP ENTIRELY unless we have a REAL handle. A null/synthetic handle
  // (__url:/__media:/__phone:) or a scraper login account means extraction
  // failed — firing discovery would waste FB/TikTok/Nitter calls on a name that
  // was never on the page (the owerri_declutter1 bug).
  const realHandle = input.handle && !input.handle.startsWith('__') && !isScraperLoginHandle(input.handle)
    ? input.handle
    : null
  if (realHandle) {
    out.cross_platform = await crossPlatform.discover({
      handle: realHandle,
      sourcePlatform: input.platform
    }).catch((err) => ({ signal_type: 'cross_platform', value: null, confidence: 0, error: err.message }))
  } else {
    out.cross_platform = { signal_type: 'cross_platform', value: null, confidence: 0, note: 'no real handle — discovery skipped' }
    logger.info({ handle: input.handle || null }, 'cross-platform discovery skipped — no real handle')
  }

  // Merge phones discovered in cross-platform bios into the phone signal.
  const phones = new Set(out.phone?.value || [])
  for (const p of out.cross_platform?.value?.phones_from_bios || []) phones.add(p)
  out.phone = {
    ...out.phone,
    value: [...phones],
    confidence: phones.size > 0 ? 100 : out.phone?.confidence || 0
  }

  out.network_graph = await network.extract({
    phones: [...phones],
    handle: input.handle,
    platform: input.platform
  }).catch((err) => ({ signal_type: 'network_graph', value: null, confidence: 0, error: err.message }))

  // Per-extractor summary so the dashboard's "0 image fingerprints" mystery
  // can be diagnosed from Render logs without re-running anything.
  logger.info({
    phones_found: phones.size,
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
    visuals_count: allVisuals.length,
    ocr_chars: ocrText.length,
    price_naira: out.price?.value?.value_naira || null
  }, 'forensics signals summary')

  return out
}

module.exports = { runAll }
