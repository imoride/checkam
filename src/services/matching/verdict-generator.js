'use strict'

const supabase = require('../../config/supabase')
const env = require('../../config/env')
const { appendFooter } = require('../messaging/navigation')
const {
  maskName, maskPhone, platformsLine, NAIRA, NAIRA_DIRECT, relativeDate
} = require('../messaging/formatter')

// Pulls the agent's public profile + every listing platform we have seen them
// on. Returns null fields gracefully if the agent isn't enriched yet.
async function enrichAgent(agent_id) {
  if (!agent_id) return null
  const [{ data: agent }, { data: phones }, { data: listings }] = await Promise.all([
    supabase.from('agents').select('display_name, primary_handle, primary_platform, status, trust_score, first_seen_at').eq('id', agent_id).single(),
    supabase.from('agent_phones').select('phone_e164').eq('agent_id', agent_id).order('first_seen_at', { ascending: true }),
    supabase.from('listings').select('source_platform, first_seen_at, price_naira').eq('agent_id', agent_id).order('first_seen_at', { ascending: true })
  ])
  const first = listings?.[0] || {}
  return {
    agent_id,
    name: agent?.display_name || agent?.primary_handle || 'Unnamed agent',
    phones: (phones || []).map((p) => p.phone_e164),
    platforms: [...new Set((listings || []).map((l) => l.source_platform).filter(Boolean))],
    first_seen: first.first_seen_at || agent?.first_seen_at,
    first_price: first.price_naira,
    trust_score: agent?.trust_score,
    status: agent?.status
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
    `This property was reported as ${data.rental_status.replace('_', ' ')} on ${relativeDate(data.status_updated_at)} ` +
    `by ${data.status_reports_count || 1} CheckAm user(s).\n` +
    'Confirm THIS specific unit is still available before paying any inspection fee.\n\n'
  )
}

// ---------- Free-preview verdicts (masked) ----------

function knownScammerVerdict(scammer) {
  const losses = scammer.total_losses ? NAIRA_DIRECT(scammer.total_losses) : 'undisclosed'
  return {
    verdict_type: 'KNOWN_SCAMMER',
    confidence: Math.round(scammer.confidence * 100),
    requires_payment: false,
    agents: [],
    message: appendFooter(
      '🚨 EXTREME WARNING — KNOWN SCAMMER\n\n' +
      'The voice in this submission matches a person previously reported for scamming.\n\n' +
      `📅 First reported: ${relativeDate(scammer.first_reported)}\n` +
      `📊 Reports against this voice: ${scammer.total_reports}\n` +
      `💸 Tracked losses: ${losses}\n\n` +
      'DO NOT ENGAGE. DO NOT SEND MONEY.\n\n' +
      'If you have already paid, contact:\n' +
      '• EFCC: 0809 326 3322\n' +
      '• Nigerian Police Force: 112\n\n' +
      'Reply REPORT_NEW if you were also affected.'
    )
  }
}

function strongMatchVerdict(top, submission) {
  const origPrice = top.first_price ? NAIRA_DIRECT(top.first_price) : 'unknown'
  const currPrice = submission?.price ? NAIRA_DIRECT(submission.price) : null
  const inflation = (top.first_price && submission?.price)
    ? submission.price - top.first_price
    : null

  let body =
    '✅ ANALYSIS COMPLETE\n\n' +
    'This property has been posted before.\n\n' +
    `👤 Agent: ${maskName(top.name)}\n` +
    `📞 Phone: ${maskPhone(top.phones?.[0])}\n` +
    `📍 Found on: ${platformsLine(top.platforms)}\n` +
    `📅 First seen: ${relativeDate(top.first_seen)}\n` +
    `💰 Original price: ${origPrice}\n`
  if (currPrice) body += `💰 Current price: ${currPrice}\n`
  if (inflation && inflation > 0) {
    body += `📈 Price inflated: ${NAIRA_DIRECT(inflation)} since first posting\n`
  }
  body +=
    '\n✓ Strongest matching signals — most likely posted FIRST\n' +
    (inflation && inflation > 0 ? '\n⚠️ This looks like a middleman chain.\n' : '') +
    '\n' + '━━━━━━━━━━━━━━━━━━' + '\n' +
    `🔓 Reveal full details for ${NAIRA(env.UNLOCK_PRICE_KOBO)}:\n` +
    '   • Full agent name\n' +
    '   • Complete phone number\n' +
    '   • Social media handles\n' +
    '   • All previous listings\n\n' +
    'Reply REVEAL to see full details\n' +
    '🔙 Reply MENU to return'

  return {
    verdict_type: 'CONFIRMED_MATCH',
    confidence: top.score,
    requires_payment: true,
    unlock_price_kobo: env.UNLOCK_PRICE_KOBO,
    agents: [top], // first = original poster
    message: body
  }
}

function multiAgentVerdict(agents, submission) {
  const [primary, ...others] = agents
  const otherCount = others.length
  const currPrice = submission?.price ? NAIRA_DIRECT(submission.price) : null

  let body =
    '🔍 ANALYSIS COMPLETE\n\n' +
    'This property has been posted by multiple agents.\n\n' +
    '🎯 MOST LIKELY ORIGINAL POSTER:\n\n' +
    `👤 Agent: ${maskName(primary.name)}\n` +
    `📞 Phone: ${maskPhone(primary.phones?.[0])}\n` +
    `📍 Found on: ${platformsLine(primary.platforms)}\n` +
    `📅 First seen: ${relativeDate(primary.first_seen)}\n` +
    (primary.first_price ? `💰 Original price: ${NAIRA_DIRECT(primary.first_price)}\n` : '') +
    '\n✓ Strongest matching signals — most likely posted FIRST\n\n' +
    '━━━━━━━━━━━━━━━━━━\n\n'

  if (otherCount > 0) {
    body += `📋 ALSO POSTED BY ${otherCount} OTHER AGENT${otherCount === 1 ? '' : 'S'}:\n\n`
    for (const a of others) {
      const seg = `• ${maskName(a.name)} — ${maskPhone(a.phones?.[0])}`
      const detail = `(${relativeDate(a.first_seen)}${a.first_price ? `, ${NAIRA_DIRECT(a.first_price)}` : ''})`
      body += `${seg} ${detail}\n`
    }
    body += '\n'
  }
  if (currPrice) body += `⚠️ Current price you were shown: ${currPrice}\n`
  body += '\nThis may be a middleman chain inflating the price.\n\n' +
    '━━━━━━━━━━━━━━━━━━\n' +
    `🔓 Reveal full contact details for ${NAIRA(env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO)}:\n` +
    `   • Full names of all ${agents.length} agents\n` +
    '   • Complete phone numbers\n' +
    '   • Social media handles\n' +
    '   • All previous listings of this property\n\n' +
    'Reply REVEAL to see full details\n' +
    '🔙 Reply MENU to return'

  return {
    verdict_type: 'MULTI_CANDIDATE',
    confidence: primary.score,
    requires_payment: true,
    unlock_price_kobo: env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO,
    agents,
    message: body
  }
}

function weakSignalVerdict() {
  return {
    verdict_type: 'WEAK_SIGNAL',
    confidence: 0,
    requires_payment: false,
    agents: [],
    message: appendFooter(
      '🤔 WEAK MATCH\n\n' +
      'A small number of signals look familiar, but not enough to confirm anyone yet.\n\n' +
      'Treat this listing as a NEW one. Inspect in person, in daylight, bring a friend, and never pay deposit before meeting the landlord.\n\n' +
      'Reply REPORT if you confirm this is a scam.'
    )
  }
}

function noMatchVerdict() {
  return {
    verdict_type: 'NEW_LISTING',
    confidence: 0,
    requires_payment: false,
    agents: [],
    message: appendFooter(
      '🆕 NEW LISTING\n\n' +
      "I haven't seen this property before. This may be:\n" +
      '✓ A genuine first-time posting\n' +
      '✓ A listing that only circulated privately\n\n' +
      "I've saved its fingerprint. If anyone else posts the same property, I'll detect it.\n\n" +
      '🛡️ SAFETY CHECKLIST:\n' +
      '✓ Inspect in person, in daylight\n' +
      '✓ Bring someone with you\n' +
      '✓ Never pay deposit before meeting landlord\n' +
      "✓ Verify landlord's identity matches deed\n" +
      '✓ Get receipt for any payment\n' +
      '✓ Take photos of the agent during inspection\n\n' +
      'Reply REPORT if you confirm this is a scam.',
      'menu_only'
    )
  }
}

// ---------- Post-payment reveal (UNMASKED) ----------

function revealMessage(agents) {
  if (!agents.length) {
    return '🔓 Reveal processed, but no verified contact details are linked to this match yet.\nWe will follow up as soon as we have them.'
  }
  const lines = agents.map((a, i) => {
    const phones = (a.phones || []).join(', ') || '—'
    return `${i + 1}. ${a.name}\n` +
      `   📞 ${phones}\n` +
      `   📍 Found on: ${platformsLine(a.platforms)}\n` +
      `   🛡️ Trust score: ${a.trust_score ?? 'n/a'}` +
      (a.first_price ? `\n   💰 Original price: ${NAIRA_DIRECT(a.first_price)}` : '') +
      (a.first_seen ? `\n   📅 First seen: ${relativeDate(a.first_seen)}` : '')
  }).join('\n\n')

  return (
    '🔓 REVEAL\n\n' +
    lines + '\n\n' +
    '⚠️ SAFETY REMINDERS:\n' +
    '✓ Inspect in person, in daylight\n' +
    '✓ Bring someone with you\n' +
    '✓ Confirm THIS specific unit is available\n' +
    '✓ Never pay deposit before meeting landlord\n\n' +
    'After your inspection I will follow up to ask how it went.'
  )
}

// ---------- Top-level orchestration ----------

async function generate({ candidates = [], submission = {}, scammer = null, listingId = null } = {}) {
  if (scammer?.is_scammer) return knownScammerVerdict(scammer)

  const banner = await rentalStatusBanner(listingId)
  const top = candidates[0]

  // Master forensic spec thresholds:
  //   < 30  → NEW_LISTING       (no meaningful overlap)
  //   30-59 → POSSIBLE_MATCH    (weak signal, warning shown)
  //   60-94 → LIKELY_MATCH      (multi-candidate reveal)
  //   ≥ 95  → CONFIRMED_MATCH   (single strong match)
  let verdict
  if (!top || top.score < 30) verdict = noMatchVerdict()
  else if (top.score < 60) verdict = weakSignalVerdict()
  else if (top.score < 95) {
    const enriched = await Promise.all(candidates.slice(0, 3).map(async (c) => {
      const e = await enrichAgent(c.agent_id)
      return { ...c, ...(e || {}) }
    }))
    verdict = multiAgentVerdict(enriched, submission)
  } else {
    const enriched = await enrichAgent(top.agent_id)
    verdict = strongMatchVerdict({ ...top, ...(enriched || {}) }, submission)
  }

  if (banner) verdict.message = banner + verdict.message
  return verdict
}

module.exports = {
  generate,
  revealMessage,
  // exported for tests
  strongMatchVerdict,
  multiAgentVerdict,
  weakSignalVerdict,
  noMatchVerdict,
  knownScammerVerdict
}
