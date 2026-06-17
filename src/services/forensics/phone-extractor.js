'use strict'

const { extractText } = require('../ai/vision')
const { transcribe } = require('../ai/whisper')
const { normalizeNigerianPhone } = require('../../utils/crypto')
const logger = require('../../utils/logger')

// Nigerian mobile: +234 or 0 followed by 7/8/9, then 0/1, then 8 more digits.
const PHONE_REGEX = /(?:\+?234|0)[789][01]\d{8}/g

// "zero eight zero one ..." spoken form — also try to capture Nigerian numbers.
// Convert spelled-out digit strings to numeric before regex.
const DIGIT_WORDS = {
  zero: '0', oh: '0', o: '0',
  one: '1', two: '2', three: '3', four: '4',
  five: '5', six: '6', seven: '7', eight: '8', nine: '9'
}

function spokenToDigits(text) {
  if (!text) return ''
  return String(text)
    .toLowerCase()
    .replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|oh|o)\b/g, (m) => DIGIT_WORDS[m] || m)
}

// Real listings write numbers with spaces, dashes, dots and brackets:
// "+234 806 667 8410", "0803-123-4567", "(0803) 123.4567". Collapse separators
// that sit BETWEEN digits so the regex sees one continuous number. We keep the
// original too, so legitimately-separate numbers aren't accidentally fused.
function collapsePhoneSeparators(text) {
  return String(text || '').replace(/(\d)[\s().\-]+(?=\d)/g, '$1')
}

function findInText(text) {
  if (!text) return []
  const base = String(text)
  const spoken = spokenToDigits(base)
  const out = new Set()
  // Search the raw text AND a separator-collapsed variant of each form.
  for (const v of [base, collapsePhoneSeparators(base), spoken, collapsePhoneSeparators(spoken)]) {
    for (const m of (v.match(PHONE_REGEX) || [])) out.add(normalizeNigerianPhone(m))
  }
  return [...out]
}

async function extract({ text, images = [], videoFrames = [], transcript, audioUrl, ocrText } = {}) {
  const phones = new Set()
  const sources = { caption: 0, ocr: 0, image_ocr: 0, frame_ocr: 0, audio_transcript: 0 }

  for (const p of findInText(text)) { phones.add(p); sources.caption++ }

  if (ocrText != null) {
    // Caller (forensics/index) already OCR'd the visuals once and shared the
    // text — reuse it instead of paying for the same Vision calls again.
    for (const p of findInText(ocrText)) { phones.add(p); sources.ocr++ }
  } else {
    for (const img of images) {
      const ocr = await extractText(img)
      for (const p of findInText(ocr)) { phones.add(p); sources.image_ocr++ }
    }
    for (const frame of videoFrames) {
      const ocr = await extractText(frame)
      for (const p of findInText(ocr)) { phones.add(p); sources.frame_ocr++ }
    }
  }

  // Use pre-computed transcript if provided, else fetch one from audioUrl.
  let tx = transcript
  if (!tx && audioUrl) tx = await transcribe(audioUrl)
  if (tx) {
    for (const p of findInText(tx)) { phones.add(p); sources.audio_transcript++ }
  }

  const value = [...phones]
  if (value.length) {
    logger.info({ phones: value.length, sources }, 'phone-extractor found numbers')
  }
  return {
    signal_type: 'phone',
    value,
    confidence: value.length > 0 ? 100 : 0,
    sources
  }
}

module.exports = { extract, findInText, PHONE_REGEX }
