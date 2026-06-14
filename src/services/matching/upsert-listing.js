'use strict'

// Create or find an agent + listing for the current submission so that all
// forensic signals can be tagged with non-null agent_id / listing_id.
// Without this, candidate-finder.addScore() drops every row because the
// stored fingerprints have no agent_id to score against.

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')

async function upsertAgentAndListing({ handle, platform, url, text, price }) {
  let agent_id = null
  let listing_id = null

  if (handle && platform) {
    try {
      const { data, error } = await supabase
        .from('agents')
        .upsert(
          {
            primary_handle: handle,
            primary_platform: platform,
            display_name: handle,
            status: 'unverified',
            last_seen_at: new Date().toISOString()
          },
          { onConflict: 'primary_handle,primary_platform', ignoreDuplicates: false }
        )
        .select('id')
        .single()
      if (error) {
        logger.warn({ err: error.message, handle, platform }, 'agent upsert failed')
      } else {
        agent_id = data?.id || null
      }
    } catch (err) {
      logger.warn({ err: err.message }, 'agent upsert threw')
    }
  }

  if (url) {
    try {
      const { data, error } = await supabase
        .from('listings')
        .upsert(
          {
            source_url: url,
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
        logger.warn({ err: error.message, url }, 'listing upsert failed')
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

module.exports = { upsertAgentAndListing }
