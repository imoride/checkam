'use strict'

// Extract Nigerian rental prices from any text.
// Handles: ₦1,600,000  |  NGN 650k  |  1.6M yearly  |  650k monthly
// Returns { value_naira, raw, period, package } for the strongest match.
//
// "Any text" now includes OCR of the video frames (input.ocrText). Most Reels
// burn the rent INTO the video ("FOR RENT ... ₦3.5M /YR") with no WhatsApp
// caption at all, so without the frame OCR the price was never seen.

const logger = require('../../utils/logger')
const { computePackage } = require('./rental-package')

// Period normaliser: most Nigerian rentals are quoted yearly. Default to that.
const PERIOD_WORDS = {
  yearly: 'yearly', year: 'yearly', annual: 'yearly', annum: 'yearly', 'p.a': 'yearly', pa: 'yearly',
  // Common Nigerian-listing misspellings of "annual".
  anual: 'yearly', anually: 'yearly', annualy: 'yearly', anum: 'yearly', perannum: 'yearly',
  monthly: 'monthly', month: 'monthly', 'p.m': 'monthly', pm: 'monthly',
  weekly: 'weekly', daily: 'daily'
}

// Patterns we try, in order of confidence.
const PATTERNS = [
  // ₦1,600,000 / N1.6m / NGN 650k / @1.2m  — explicit price marker. "@" is the
  // near-universal Nigerian-listing price marker ("@600k", "@1.2m" = "at price").
  {
    name: 'explicit_currency',
    re: /(?:₦|NGN\s*|N|naira\s*|@)\s*([\d][\d,]*(?:\.\d+)?)\s*([kKmM])?/g,
    confidence: 95
  },
  // 1.6M yearly / 650k monthly / 1.2m anual  — implicit currency, period-anchored
  {
    name: 'period_anchored',
    re: /([\d][\d,]*(?:\.\d+)?)\s*([kKmM])\s*(?:per\s*)?(yearly|monthly|year|month|annum|annual|anual|anually|p\.?a|p\.?m)/gi,
    confidence: 80
  },
  // 2,500,000 yearly / 1600000 monthly — full number, no currency, no suffix.
  {
    name: 'number_period',
    re: /(\d{1,3}(?:,\d{3})+|\d{6,9})\s*(?:per\s*)?(yearly|monthly|year|month)/gi,
    confidence: 75
  },
  // 2.5M / 650k on their own (slang "2.5milly" normalises to "2.5M" first).
  // Lowest confidence so a real currency/period quote always wins the tie.
  {
    name: 'bare_magnitude',
    re: /([\d][\d,]*(?:\.\d+)?)\s*([kKmM])\b/g,
    confidence: 60
  }
]

// Normalise spelled-out magnitudes and period slang BEFORE the patterns run, so
// "2.5 million yearly", "2.5milly", "650k mthly", "2.5m /annum" all reduce to a
// form the regexes already understand (2.5M yearly / 650k monthly / 2.5M yearly).
function normalizeMagnitudes(text) {
  return String(text || '')
    .replace(/milly/gi, 'M')
    .replace(/million/gi, 'M')
    .replace(/\bmill\b/gi, 'M')
    .replace(/thousand/gi, 'k')
    .replace(/\/?\s*mthly\b/gi, ' monthly')
    .replace(/\/?\s*mth\b/gi, ' monthly')
    .replace(/\/?\s*annum\b/gi, ' yearly')
    .replace(/\/?\s*yr\b/gi, ' yearly')
    .replace(/\/?\s*mo\b/gi, ' monthly')
    .replace(/\bp\.?\s*a\b/gi, ' yearly')
    .replace(/\bp\.?\s*m\b/gi, ' monthly')
}

// Period detected in the same sentence/window — boosts confidence.
const PERIOD_RE = /(yearly|monthly|year|month|annum|annual|anually|anual|p\.?a|p\.?m|daily|weekly)/i

function parseAmount(raw, suffix) {
  if (!raw) return null
  const num = parseFloat(String(raw).replace(/,/g, ''))
  if (!Number.isFinite(num)) return null
  const s = (suffix || '').toLowerCase()
  if (s === 'k') return Math.round(num * 1000)
  if (s === 'm') return Math.round(num * 1000000)
  return Math.round(num)
}

// Best-effort extraction of an explicitly-stated, labelled fee.
// e.g. "agency fee 350k", "agreement: ₦350,000", "caution 200k".
// Returns the naira amount or null. Guarded by the caller against absurd values.
function extractLabeledFee(haystack, labelRe) {
  if (!haystack) return null
  const re = new RegExp(
    labelRe.source +
      '[^\\d₦]{0,15}(?:₦|NGN\\s*|N)?\\s*([\\d][\\d,]*(?:\\.\\d+)?)\\s*([kKmM])?',
    'i'
  )
  const m = haystack.match(re)
  if (!m) return null
  return parseAmount(m[1], m[2])
}

function periodNear(text, idx) {
  // Look 25 chars before and 35 chars after the match for a period word.
  const window = text.slice(Math.max(0, idx - 25), idx + 35)
  const m = window.match(PERIOD_RE)
  if (!m) return null
  return PERIOD_WORDS[m[1].toLowerCase().replace('.', '')] || null
}

// Sanity floor / ceiling for Nigerian rental quotes. Most legit rentals fall
// between ₦50,000 and ₦50,000,000. Anything outside that is probably noise
// (e.g. follower count, "1B views").
function withinSanity(value, period) {
  if (period === 'yearly') return value >= 50000 && value <= 50000000
  if (period === 'monthly') return value >= 5000 && value <= 5000000
  return value >= 5000 && value <= 50000000
}

function extract({ text, transcript, ocrText } = {}) {
  // OCR text (burned-in video caption) is a first-class source alongside the
  // typed caption and the audio transcript.
  const rawHaystack = [text || '', ocrText || '', transcript || ''].filter(Boolean).join('\n')
  if (!rawHaystack) {
    return { signal_type: 'price', value: null, confidence: 0 }
  }
  const haystack = normalizeMagnitudes(rawHaystack)

  const candidates = []
  for (const pat of PATTERNS) {
    let m
    pat.re.lastIndex = 0
    while ((m = pat.re.exec(haystack)) != null) {
      const amount = parseAmount(m[1], m[2])
      if (amount == null) continue
      const period = (pat.name === 'period_anchored' ? PERIOD_WORDS[m[3]?.toLowerCase().replace('.', '')] : null)
        || periodNear(haystack, m.index)
        || 'yearly'
      if (!withinSanity(amount, period)) continue
      candidates.push({
        value_naira: amount,
        raw: m[0].trim(),
        period,
        confidence: pat.confidence,
        pattern: pat.name
      })
    }
  }

  if (!candidates.length) return { signal_type: 'price', value: null, confidence: 0 }

  // Prefer the highest-confidence candidate; tie-break on largest amount
  // (people usually advertise the yearly rate prominently).
  candidates.sort((a, b) => b.confidence - a.confidence || b.value_naira - a.value_naira)
  const best = candidates[0]

  // Pull any explicitly-itemised fees out of the same haystack. Sanity-guard:
  // a real fee is below the rent and above ₦1,000 (rejects "10%" → 10 etc.).
  const sane = (v) => Number.isFinite(v) && v > 1000 && v < best.value_naira
  const rawAgent = extractLabeledFee(haystack, /agen(?:cy|t)\s*(?:fee)?/)
  const rawAgreement = extractLabeledFee(haystack, /(?:agreement|legal)\s*(?:fee)?/)
  const rawCaution = extractLabeledFee(haystack, /(?:caution|security|refundable)\s*(?:fee|deposit)?/)

  const pkg = computePackage({
    rent_naira: best.value_naira,
    period: best.period,
    agentFee: sane(rawAgent) ? rawAgent : null,
    agreementFee: sane(rawAgreement) ? rawAgreement : null,
    cautionFee: sane(rawCaution) ? rawCaution : null
  })

  logger.info({ best, package: pkg, total_candidates: candidates.length }, 'price extracted')
  return {
    signal_type: 'price',
    value: { ...best, package: pkg },
    confidence: best.confidence
  }
}

module.exports = { extract, parseAmount, withinSanity }
