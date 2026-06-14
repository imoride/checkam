'use strict'

// Strip share-tracking params and trailing slash so that the SAME listing
// pasted twice (with different ?igsh / ?si / ?utm_*) matches as one URL.

const TRACKING_PARAMS = new Set([
  'igsh', 'igshid',                              // Instagram
  'si',                                          // TikTok, YouTube
  'fbclid', 'mibextid',                          // Facebook
  's', 't',                                      // X / Twitter
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'gclid', 'mc_cid', 'mc_eid', 'ref', 'ref_src', 'ref_url'
])

function normaliseUrl(input) {
  if (!input) return null
  let url
  try { url = new URL(input.trim()) } catch { return input.trim() }

  url.hash = ''
  url.hostname = url.hostname.toLowerCase().replace(/^m\./, 'www.').replace(/^www\.www\./, 'www.')

  const keep = []
  for (const [k, v] of url.searchParams.entries()) {
    if (!TRACKING_PARAMS.has(k.toLowerCase())) keep.push([k, v])
  }
  url.search = ''
  for (const [k, v] of keep) url.searchParams.append(k, v)

  let out = url.toString()
  // Drop trailing slash on the path (but preserve "/" for root).
  if (out.endsWith('/') && url.pathname !== '/') out = out.slice(0, -1)
  return out
}

module.exports = { normaliseUrl }
