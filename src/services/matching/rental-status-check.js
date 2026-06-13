'use strict'

// Rental-status check (v3 spec §2 Path 2).
// If a submission's URL or pHash matches an existing listing that has been
// reported as rented or scam, return a warning header to prepend to the verdict.

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')

async function check({ url, imageFingerprints }) {
  try {
    let listing = null

    if (url) {
      const { data } = await supabase
        .from('listings')
        .select('id, rental_status, status_updated_at, status_reports_count, source_url')
        .eq('source_url', url)
        .limit(1)
        .maybeSingle()
      if (data) listing = data
    }

    if (!listing && imageFingerprints?.length) {
      const phashes = imageFingerprints.map((f) => f.phash).filter(Boolean)
      if (phashes.length) {
        const { data: matches } = await supabase
          .from('image_fingerprints')
          .select('submission_id, phash')
          .in('phash', phashes)
          .limit(5)
        const subIds = (matches || []).map((m) => m.submission_id).filter(Boolean)
        if (subIds.length) {
          const { data: subs } = await supabase
            .from('submissions')
            .select('matched_agent_id')
            .in('id', subIds)
          const agentIds = (subs || []).map((s) => s.matched_agent_id).filter(Boolean)
          if (agentIds.length) {
            const { data } = await supabase
              .from('listings')
              .select('id, rental_status, status_updated_at, status_reports_count, source_url')
              .in('agent_id', agentIds)
              .neq('rental_status', 'available')
              .order('status_updated_at', { ascending: false })
              .limit(1)
              .maybeSingle()
            if (data) listing = data
          }
        }
      }
    }

    if (!listing) return null
    if (listing.rental_status === 'available' || !listing.rental_status) return null

    return buildWarning(listing)
  } catch (err) {
    logger.warn({ err: err.message }, 'rental status check failed')
    return null
  }
}

function buildWarning(listing) {
  const when = listing.status_updated_at
    ? new Date(listing.status_updated_at).toISOString().slice(0, 10)
    : 'recently'
  const count = listing.status_reports_count || 1

  if (listing.rental_status === 'scam') {
    return (
      '🚨 STATUS WARNING — REPORTED AS SCAM\n\n' +
      `This listing was flagged as a scam on ${when} by ${count} CheckAm user(s).\n\n` +
      'Do NOT pay any inspection fee or deposit. If contacted, capture voice notes and reply REPORT.\n\n' +
      '━━━━━━━━━━━━━━━━━━\n'
    )
  }

  // rented_reported or rented_confirmed
  return (
    '⚠️ STATUS WARNING — REPORTED AS RENTED OUT\n\n' +
    `This property was reported as rented on ${when} by ${count} CheckAm user(s).\n\n` +
    'Before paying ₦1,000 to unlock the contact:\n' +
    '✓ Ask the agent if THIS specific unit is available\n' +
    "✓ Request a fresh video tour with today's date visible\n" +
    '✓ Do not pay any inspection fee until confirmed\n\n' +
    '━━━━━━━━━━━━━━━━━━\n'
  )
}

module.exports = { check }
