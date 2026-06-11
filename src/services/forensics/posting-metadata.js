'use strict'

// Posting-time metadata: when, where, how often. We can derive a lot from URL +
// timestamps without scraping the platform — and what we can't, we collect on
// the platform-fetch step (Phase 3).

function detectPlatform(url) {
  if (!url) return null
  if (/facebook\.com|fb\.com/i.test(url)) return 'facebook'
  if (/instagram\.com/i.test(url)) return 'instagram'
  if (/tiktok\.com/i.test(url)) return 'tiktok'
  if (/(x\.com|twitter\.com)/i.test(url)) return 'twitter'
  if (/jiji\.ng/i.test(url)) return 'jiji'
  if (/propertypro/i.test(url)) return 'propertypro'
  return 'other'
}

function postedAtBucket(date) {
  if (!date) return null
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) return null
  // West Africa Time bucket — most Nigerian agents post between 8am and 10pm WAT.
  // Storing only hour-of-day + day-of-week is enough for behavioural pattern matching.
  const wat = new Date(d.getTime() + 60 * 60 * 1000) // UTC+1
  return { hour: wat.getUTCHours(), dow: wat.getUTCDay() }
}

async function extract({ url, postedAt, platformMeta } = {}) {
  const platform = detectPlatform(url)
  const bucket = postedAtBucket(postedAt)
  const value = {
    platform,
    posted_at_iso: postedAt || null,
    posting_window: bucket,
    repost_count: platformMeta?.repost_count ?? null,
    edit_count: platformMeta?.edit_count ?? null
  }
  const has_data = Boolean(platform || bucket || platformMeta)
  return {
    signal_type: 'posting_metadata',
    value: has_data ? value : null,
    confidence: has_data ? 60 : 0
  }
}

module.exports = { extract, detectPlatform, postedAtBucket }
