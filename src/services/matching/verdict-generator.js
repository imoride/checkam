'use strict'

const supabase = require('../../config/supabase')
const env = require('../../config/env')

const NAIRA = (kobo) => `₦${(kobo / 100).toLocaleString('en-NG')}`

function formatSignals(matching) {
  if (!matching) return ''
  return Object.keys(matching)
    .map((k) => `• ${k.replace(/_/g, ' ')} (${matching[k]} pts)`)
    .join('\n')
}

function formatDate(iso) {
  if (!iso) return 'unknown'
  return new Date(iso).toLocaleDateString('en-NG', { year: 'numeric', month: 'short', day: 'numeric' })
}

async function enrichCandidate(c) {
  if (!c?.agent_id) return c
  const [{ data: agent }, { data: listing }] = await Promise.all([
    supabase.from('agents').select('display_name, primary_handle, status, trust_score, first_seen_at').eq('id', c.agent_id).single(),
    supabase.from('listings').select('source_platform, first_seen_at, price_naira').eq('agent_id', c.agent_id).order('first_seen_at', { ascending: true }).limit(1).maybeSingle()
  ])
  return {
    ...c,
    agent_name: agent?.display_name || agent?.primary_handle || 'Unnamed agent',
    agent_status: agent?.status,
    trust_score: agent?.trust_score,
    first_seen: listing?.first_seen_at || agent?.first_seen_at,
    first_platform: listing?.source_platform,
    original_price: listing?.price_naira
  }
}

function knownScammerVerdict(scammer) {
  const losses = scammer.total_losses ? NAIRA(scammer.total_losses * 100) : 'undisclosed'
  return {
    verdict_type: 'KNOWN_SCAMMER',
    confidence: Math.round(scammer.confidence * 100),
    requires_payment: false,
    candidates: [],
    message:
      '🚨 EXTREME WARNING — KNOWN SCAMMER\n\n' +
      'The voice in this submission matches a person previously reported for scamming.\n\n' +
      `📅 First reported: ${formatDate(scammer.first_reported)}\n` +
      `📊 Reports against this voice: ${scammer.total_reports}\n` +
      `💸 Tracked losses: ${losses}\n\n` +
      'DO NOT ENGAGE. DO NOT SEND MONEY.\n\n' +
      'If you have already paid, contact:\n' +
      '• EFCC: 0809 326 3322\n' +
      '• Nigerian Police Force: 112\n\n' +
      'Reply REPORT_NEW if you were also affected.'
  }
}

async function rentalStatusBanner(listingId) {
  if (!listingId) return ''
  const { data } = await supabase
    .from('listings')
    .select('rental_status, status_updated_at, status_reports_count')
    .eq('id', listingId)
    .maybeSingle()
  if (!data || data.rental_status === 'available') return ''
  return (
    '⚠️ STATUS WARNING\n' +
    `This property was reported as ${data.rental_status.replace('_', ' ')} on ${formatDate(data.status_updated_at)} ` +
    `by ${data.status_reports_count || 1} CheckAm user(s).\n` +
    'Confirm THIS specific unit is still available before paying any inspection fee.\n\n'
  )
}

function strongMatchVerdict(c, submission) {
  const price = c.original_price ? NAIRA(c.original_price * 100) : 'unknown'
  const submitted = submission?.price ? NAIRA(submission.price * 100) : null
  return {
    verdict_type: 'CONFIRMED_MATCH',
    confidence: c.score,
    requires_payment: true,
    unlock_price_kobo: env.UNLOCK_PRICE_KOBO,
    candidates: [c],
    message:
      `🎯 CONFIRMED MATCH (${c.score}%)\n\n` +
      'This property has been posted before.\n\n' +
      `📅 First seen: ${formatDate(c.first_seen)}\n` +
      `📍 Source: ${c.first_platform || 'unknown'}\n` +
      `💰 Original price: ${price}\n` +
      (submitted ? `📊 Submitted price: ${submitted}\n` : '') +
      '\nMatching signals:\n' + formatSignals(c.matching_signals) + '\n\n' +
      `🔓 Pay ${NAIRA(env.UNLOCK_PRICE_KOBO)} to unlock the original poster's full contact details.\n\n` +
      '⚠️ Even with verified contacts, always inspect in person, in daylight, with someone.'
  }
}

function multiCandidateVerdict(candidates) {
  const medals = ['🥇', '🥈', '🥉']
  const lines = candidates.map((c, i) =>
    `${medals[i]} ${c.score}% likely — ${c.agent_name}\n` +
    `   Signals: ${Object.keys(c.matching_signals).map((k) => k.replace(/_/g, ' ')).join(', ')}\n` +
    `   First seen: ${formatDate(c.first_seen)}` +
    (c.original_price ? ` @ ${NAIRA(c.original_price * 100)}` : '')
  ).join('\n\n')

  return {
    verdict_type: 'MULTI_CANDIDATE',
    confidence: candidates[0].score,
    requires_payment: true,
    unlock_price_kobo: env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO,
    candidates,
    message:
      '🔍 POSSIBLE MATCHES FOUND\n\n' +
      `We could not confirm one single agent, but we found ${candidates.length} possible matches:\n\n` +
      lines + '\n\n' +
      `🔓 Pay ${NAIRA(env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO)} to unlock ALL ${candidates.length} candidate contacts.\n\n` +
      '⚠️ One of these is likely your real source. Contacting every option protects you from middlemen.'
  }
}

function weakSignalVerdict() {
  return {
    verdict_type: 'WEAK_SIGNAL',
    confidence: 0,
    requires_payment: false,
    candidates: [],
    message:
      '🤔 WEAK MATCH\n\n' +
      'A small number of signals look familiar, but not enough to confirm anyone yet.\n\n' +
      'Treat this listing as a NEW one. Inspect in person, in daylight, bring a friend, and never pay deposit before meeting the landlord.\n\n' +
      'Reply REPORT if you confirm this is a scam.'
  }
}

function noMatchVerdict() {
  return {
    verdict_type: 'NEW_LISTING',
    confidence: 0,
    requires_payment: false,
    candidates: [],
    message:
      '🆕 NEW LISTING\n\n' +
      'We have not seen this property before. This may be:\n' +
      '✓ A genuine first-time posting\n' +
      '✓ A listing that only circulated privately\n\n' +
      'We have saved its forensic fingerprint. If anyone else posts the same property, we will detect it.\n\n' +
      '🛡️ SAFETY CHECKLIST:\n' +
      '✓ Inspect in person, in daylight\n' +
      '✓ Bring someone with you\n' +
      '✓ Never pay deposit before meeting landlord\n' +
      "✓ Verify landlord's identity card matches deed\n" +
      '✓ Get receipt for any payment\n' +
      '✓ Take photos of the agent during inspection\n\n' +
      'Reply REPORT if you confirm this is a scam.'
  }
}

async function generate({ candidates = [], submission = {}, scammer = null, listingId = null } = {}) {
  if (scammer?.is_scammer) return knownScammerVerdict(scammer)

  const banner = await rentalStatusBanner(listingId)
  const top = candidates[0]

  let verdict
  if (!top || top.score < 25) verdict = noMatchVerdict()
  else if (top.score < 50) verdict = weakSignalVerdict()
  else if (top.score < 95) {
    const enriched = await Promise.all(candidates.slice(0, 3).map(enrichCandidate))
    verdict = multiCandidateVerdict(enriched)
  } else {
    const enriched = await enrichCandidate(top)
    verdict = strongMatchVerdict(enriched, submission)
  }

  if (banner) verdict.message = banner + verdict.message
  return verdict
}

module.exports = {
  generate,
  // export building blocks for tests
  strongMatchVerdict,
  multiCandidateVerdict,
  weakSignalVerdict,
  noMatchVerdict,
  knownScammerVerdict
}
