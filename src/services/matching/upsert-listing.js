'use strict'

// Create or find an agent + listing for the current submission so that all
// forensic signals can be tagged with non-null agent_id / listing_id.
// Without this, candidate-finder.addScore() drops every row because the
// stored fingerprints have no agent_id to score against.

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')
const { normaliseUrl } = require('./url-normalise')

async function upsertAgentAndListing({ handle, platform, url, text, price }) {
  let agent_id = null
  let listing_id = null
  const normalisedUrl = normaliseUrl(url)

  // FALLBACK: if no real handle could be extracted, synthesise one from the
  // normalised URL so the listing still has an agent for matching. A future
  // submission discovering the real handle can be reconciled by an admin.
  let effectiveHandle = handle
  let effectivePlatform = platform || (normalisedUrl ? detectPlatform(normalisedUrl) : null)
  if (!effectiveHandle && normalisedUrl) {
    effectiveHandle = `__url:${normalisedUrl}`.slice(0, 250)
    effectivePlatform = effectivePlatform || 'unknown'
  }

  if (effectiveHandle && effectivePlatform) {
    try {
      const { data, error } = await supabase
        .from('agents')
        .upsert(
          {
            primary_handle: effectiveHandle,
            primary_platform: effectivePlatform,
            display_name: handle || 'Unverified listing source',
            status: 'unverified',
            last_seen_at: new Date().toISOString()
          },
          { onConflict: 'primary_handle,primary_platform', ignoreDuplicates: false }
        )
        .select('id')
        .single()
      if (error) {
        logger.warn({ err: error.message, handle: effectiveHandle, platform: effectivePlatform }, 'agent upsert failed')
      } else {
        agent_id = data?.id || null
      }
    } catch (err) {
      logger.warn({ err: err.message }, 'agent upsert threw')
    }
  }

  if (normalisedUrl) {
    try {
      const { data, error } = await supabase
        .from('listings')
        .upsert(
          {
            source_url: normalisedUrl,
            agent_id,
            source_platform: platform || null,
            raw_text: text ? text.slice(0, 2000) : null,
            price_naira: price || null,
            last_seen_at: new Date().toISOString()
          },
          { onConflict: 'source_url', ignoreDuplicates: false }
        )
        .select('id, agent_id')
        .single()
      if (error) {
        logger.warn({ err: error.message, url: normalisedUrl }, 'listing upsert failed')
      } else {
        listing_id = data?.id || null
        if (!agent_id && data?.agent_id) agent_id = data.agent_id
      }
    } catch (err) {
      logger.warn({ err: err.message }, 'listing upsert threw')
    }
  }

  return { agent_id, listing_id }
}

function detectPlatform(url) {
  if (/instagram\.com/i.test(url)) return 'instagram'
  if (/tiktok\.com/i.test(url)) return 'tiktok'
  if (/facebook\.com|fb\.watch/i.test(url)) return 'facebook'
  if (/twitter\.com|x\.com/i.test(url)) return 'x'
  return 'unknown'
}

module.exports = { upsertAgentAndListing }
