'use strict'

const { extractText } = require('../ai/vision')
const { normalizeNigerianPhone } = require('../../utils/crypto')

// Nigerian mobile: +234 or 0 followed by 7/8/9, then 0/1, then 8 more digits.
const PHONE_REGEX = /(?:\+?234|0)[789][01]\d{8}/g

function findInText(text) {
  if (!text) return []
  const out = new Set()
  const matches = String(text).match(PHONE_REGEX) || []
  for (const m of matches) out.add(normalizeNigerianPhone(m))
  return [...out]
}

async function extract({ text, images = [], videoFrames = [] } = {}) {
  const phones = new Set()

  for (const p of findInText(text)) phones.add(p)

  for (const img of images) {
    const ocr = await extractText(img)
    for (const p of findInText(ocr)) phones.add(p)
  }

  for (const frame of videoFrames) {
    const ocr = await extractText(frame)
    for (const p of findInText(ocr)) phones.add(p)
  }

  const value = [...phones]
  return {
    signal_type: 'phone',
    value,
    confidence: value.length > 0 ? 100 : 0
  }
}

module.exports = { extract, findInText, PHONE_REGEX }
