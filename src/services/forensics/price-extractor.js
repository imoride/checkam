'use strict'

// Extract Nigerian rental prices from any text.
// Handles: ₦1,600,000  |  NGN 650k  |  1.6M yearly  |  650k monthly
// Returns { value_naira, raw, period } for the strongest match.

const logger = require('../../utils/logger')

// Period normaliser: most Nigerian rentals are quoted yearly. Default to that.
const PERIOD_WORDS = {
  yearly: 'yearly', year: 'yearly', annual: 'yearly', annum: 'yearly', 'p.a': 'yearly', pa: 'yearly',
  monthly: 'monthly', month: 'monthly', 'p.m': 'monthly', pm: 'monthly',
  weekly: 'weekly', daily: 'daily'
}

// Patterns we try, in order of confidence.
const PATTERNS = [
  // ₦1,600,000 / N1.6m / NGN 650k / N650,000  — explicit currency marker
  {
    name: 'explicit_currency',
    re: /(?:₦|NGN\s*|N|naira\s*)\s*([\d][\d,]*(?:\.\d+)?)\s*([kKmM])?/g,
    confidence: 95
  },
  // 1.6M yearly / 650k monthly  — implicit currency, period-anchored
  {
    name: 'period_anchored',
    re: /([\d][\d,]*(?:\.\d+)?)\s*([kKmM])\s*(?:per\s*)?(yearly|monthly|year|month|annum|annual|p\.?a|p\.?m)/gi,
    confidence: 80
  }
]

// Period detected in the same sentence/window — boosts confidence.
const PERIOD_RE = /(yearly|monthly|year|month|annum|annual|p\.?a|p\.?m|daily|weekly)/i

function parseAmount(raw, suffix) {
  if (!raw) return null
  const num = parseFloat(String(raw).replace(/,/g, ''))
  if (!Number.isFinite(num)) return null
  const s = (suffix || '').toLowerCase()
  if (s === 'k') return Math.round(num * 1000)
  if (s === 'm') return Math.round(num * 1000000)
  return Math.round(num)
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

function extract({ text, transcript } = {}) {
  const haystack = [text || '', transcript || ''].filter(Boolean).join('\n')
  if (!haystack) {
    return { signal_type: 'price', value: null, confidence: 0 }
  }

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
  logger.info({ best, total_candidates: candidates.length }, 'price extracted')
  return {
    signal_type: 'price',
    value: best,
    confidence: best.confidence
  }
}

module.exports = { extract, parseAmount, withinSanity }
