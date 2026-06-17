'use strict'

// Create or find an agent + listing for the current submission so that all
// forensic signals can be tagged with non-null agent_id / listing_id.
// Without this, candidate-finder.addScore() drops every row because the
// stored fingerprints have no agent_id to score against.

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')
const { normaliseUrl } = require('./url-normalise')

function syntheticMediaKey(signals) {
  // Prefer image pHash (cheap, stable for re-encodes). Fall back to audio
  // chromaprint lookup_key for video-only forwards with no extractable image.
  const phash = signals?.image_fingerprint?.value?.[0]?.phash
  if (phash) return { handle: `__media:${phash}`, source: 'image_phash' }
  const lookupKey = signals?.audio_fingerprint?.value?.lookup_key
  if (lookupKey) return { handle: `__media:audio:${lookupKey}`, source: 'audio_chromaprint' }
  return null
}

async function upsertAgentAndListing({ phone = null, handle, platform, url, text, price, postedAt, signals = null }) {
  let agent_id = null
  let listing_id = null
  const normalisedUrl = normaliseUrl(url)

  // IDENTITY = PHONE. When the submitter gave a phone, the agent is keyed by
  // that phone (`__phone:<e164>`), NEVER by the scraped handle. The scraped
  // handle, if any, is kept as display_name only. This is what stops a
  // mis-scraped handle (e.g. "@Precious_Homes") from ever becoming an identity.
  //
  // FALLBACK 1: no phone, no real handle, but URL → __url:<url> placeholder.
  // FALLBACK 2: no phone, no handle, no URL, but media fingerprint →
  //             __media:<fingerprint> placeholder (forwarded-media re-match).
  let effectiveHandle = phone ? `__phone:${phone}`.slice(0, 250) : handle
  let effectivePlatform = phone ? 'phone' : (platform || (normalisedUrl ? detectPlatform(normalisedUrl) : null))
  let syntheticUrlForListing = normalisedUrl
  if (!effectiveHandle && normalisedUrl) {
    effectiveHandle = `__url:${normalisedUrl}`.slice(0, 250)
    effectivePlatform = effectivePlatform || 'unknown'
  } else if (!effectiveHandle && !normalisedUrl) {
    const media = syntheticMediaKey(signals)
    if (media) {
      effectiveHandle = media.handle.slice(0, 250)
      effectivePlatform = 'whatsapp_forward'
      // Use the synthetic handle as the listings.source_url so url-exact match
      // on re-submit (same forwarded media) reuses the same listing row.
      syntheticUrlForListing = effectiveHandle
      logger.info({ source: media.source, handle: effectiveHandle.slice(0, 60) },
        'synthesised __media: agent for forwarded submission')
    }
  }
  // A phone-keyed agent with no URL still needs a listing key. Fall back to the
  // synthetic media key, else the phone identity itself.
  if (phone && !syntheticUrlForListing) {
    syntheticUrlForListing = (syntheticMediaKey(signals)?.handle || effectiveHandle).slice(0, 250)
  }

  if (effectiveHandle && effectivePlatform) {
    try {
      const { data, error } = await supabase
        .from('agents')
        .upsert(
          {
            primary_handle: effectiveHandle,
            primary_platform: effectivePlatform,
            // display_name is the real platform handle ONLY. Never accept caption
            // text or scraped description here; a generic placeholder is fine
            // and the dashboard can manually upgrade it.
            display_name: handle ? handle : `${effectivePlatform}: unverified`,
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

  if (syntheticUrlForListing) {
    try {
      const { data, error } = await supabase
        .from('listings')
        .upsert(
          {
            source_url: syntheticUrlForListing,
            agent_id,
            source_platform: platform || effectivePlatform || null,
            raw_text: text ? text.slice(0, 2000) : null,
            price_naira: price || null,
            // first_seen_at = true post date from the platform when we have it;
            // otherwise leave NULL on insert (defaults to created_at == NOW).
            // upsert won't downgrade a known first_seen_at because the column
            // is only set on insert via this payload, never overwritten.
            first_seen_at: postedAt || undefined,
            last_seen_at: new Date().toISOString()
          },
          { onConflict: 'source_url', ignoreDuplicates: false }
        )
        .select('id, agent_id')
        .single()
      if (error) {
        logger.warn({ err: error.message, url: syntheticUrlForListing }, 'listing upsert failed')
      } else {
        listing_id = data?.id || null
        if (!agent_id && data?.agent_id) agent_id = data.agent_id
      }

      // If we now have a real agent_id but the listing previously stored a
      // __url: placeholder agent_id, force the update so future reveals show
      // the real handle instead of "platform: unverified".
      if (agent_id && handle && data?.agent_id && data.agent_id !== agent_id) {
        await supabase.from('listings')
          .update({ agent_id })
          .eq('id', data.id)
        logger.info({ listing_id: data.id, old_agent: data.agent_id, new_agent: agent_id },
          'reassigned listing from placeholder to real agent')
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
