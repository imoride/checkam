'use strict'

const supabase = require('../../config/supabase')
const env = require('../../config/env')
const { appendFooter } = require('../messaging/navigation')
const { findEarliestPoster } = require('./earliest-poster')
const { findLinkedAgents } = require('./identity-linker')
const { tier: trustTier } = require('../trust/trust-score')
const { computePackage } = require('../forensics/rental-package')
const {
  maskName, maskPhone, formatPhone, platformsLine, PLATFORM_LABELS, NAIRA, NAIRA_DIRECT, relativeDate
} = require('../messaging/formatter')

// Renders the money section of a verdict: the advertised rent plus the standard
// Nigerian fee package (agent + legal), so a tenant sees the REAL up-front cost,
// not just the headline rent. Fees are estimated at the 10%+10% convention
// unless the listing itemised them, in which case "(est.)" is dropped.
function priceBlock(submission) {
  const rent = submission?.price
  if (!rent) return '💰 Posted price: not detected\n'
  const pkg = submission?.package || computePackage({ rent_naira: rent })
  if (!pkg) return `💰 Posted price: ${NAIRA_DIRECT(rent)}\n`
  const per = pkg.period === 'monthly' ? '/mo' : pkg.period === 'yearly' ? '/yr' : ''
  const estTag = pkg.estimated ? ' (est.)' : ''
  const feeTag = pkg.estimated ? ' (est. 10%)' : ''
  let s = `💰 Rent: ${NAIRA_DIRECT(pkg.rent_naira)}${per}\n`
  s += `🧾 Agent fee${feeTag}: ${NAIRA_DIRECT(pkg.agent_fee_naira)}\n`
  s += `📄 Legal/agreement${feeTag}: ${NAIRA_DIRECT(pkg.agreement_fee_naira)}\n`
  if (pkg.caution_fee_naira) s += `🔐 Caution deposit: ${NAIRA_DIRECT(pkg.caution_fee_naira)}\n`
  s += `📦 Total package${estTag}: ${NAIRA_DIRECT(pkg.total_package_naira)}\n`
  return s
}

// Pulls the agent's public profile + every listing platform we have seen them
// on. Returns null fields gracefully if the agent isn't enriched yet.
async function enrichAgent(agent_id) {
  if (!agent_id) return null
  const [{ data: agent }, { data: phones }, { data: listings }] = await Promise.all([
    supabase.from('agents').select('display_name, primary_handle, primary_platform, status, trust_score, first_seen_at').eq('id', agent_id).single(),
    supabase.from('agent_phones').select('phone_e164').eq('agent_id', agent_id).order('first_seen_at', { ascending: true }),
    supabase.from('listings').select('source_platform, first_seen_at, created_at, price_naira').eq('agent_id', agent_id).order('first_seen_at', { ascending: true })
  ])
  const first = listings?.[0] || {}

  // BUG 1: detect placeholder agents whose primary_handle is "__url:..." or whose
  // display_name follows the "{platform}: unverified" fallback. Never let the
  // verdict copy mask one of these — they leak as "ins*** u***" etc.
  const isPlaceholder =
    !!agent?.primary_handle?.startsWith('__url:') ||
    !!agent?.display_name?.toLowerCase()?.endsWith(': unverified')

  // BUG 2: distinguish a platform-supplied first_seen_at from the DB default
  // (which equals created_at). If the two timestamps differ by more than 5
  // seconds, the value came from the JSON-blob postedAt and is the REAL post
  // date. Otherwise it's just when CheckAm first observed the listing.
  let first_seen_source = 'checkam'
  if (first.first_seen_at && first.created_at) {
    const fs = new Date(first.first_seen_at).getTime()
    const cr = new Date(first.created_at).getTime()
    if (Number.isFinite(fs) && Number.isFinite(cr) && Math.abs(fs - cr) > 5000) {
      first_seen_source = 'platform'
    }
  }

  return {
    agent_id,
    // When the agent is a placeholder we keep name=null so the verdict copy
    // can show a generic "source handle could not be verified" line.
    name: isPlaceholder ? null : (agent?.display_name || agent?.primary_handle || 'Unnamed agent'),
    primary_handle: isPlaceholder ? null : agent?.primary_handle,
    is_placeholder: isPlaceholder,
    phones: (phones || []).map((p) => p.phone_e164),
    platforms: [...new Set((listings || []).map((l) => l.source_platform).filter(Boolean))],
    first_seen: first.first_seen_at || agent?.first_seen_at,
    first_seen_source,
    first_price: first.price_naira,
    listings_count: listings?.length || 0,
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

// ---------- Shared source-report helpers ----------

// Signal-count block shown at the top of every free-preview report.
function signalsBlock(stats = {}) {
  const { matchingListings = 0, uniqueAgents = 0, phonesFound = 0 } = stats
  const hasMatches = matchingListings > 0 || phonesFound > 0
  const verb = hasMatches ? 'found' : 'checked'
  return (
    `📡 Signals ${verb}:\n` +
    `   • ${matchingListings} matching listing${matchingListings !== 1 ? 's' : ''}\n` +
    `   • ${uniqueAgents} matching account${uniqueAgents !== 1 ? 's' : ''}\n` +
    `   • ${phonesFound} phone number${phonesFound !== 1 ? 's' : ''} found\n`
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
    const tierObj = Number.isFinite(a.trust_score) ? trustTier(a.trust_score) : null
    const trustText = tierObj
      ? `${a.trust_score}/100 ${tierObj.emoji} ${tierObj.label}`
      : 'n/a'
    return `${i + 1}. ${a.name}\n` +
      `   📞 ${phones}\n` +
      `   📍 Found on: ${platformsLine(a.platforms)}\n` +
      `   🛡️ Trust score: ${trustText}` +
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
// New verdict logic compares the USER-submitted agent vs the EARLIEST poster
// of the same property:
//   A) user IS the original poster      → VERIFIED_ORIGINAL
//   B) user is a RE-POSTER (later)       → SUSPICIOUS_REPOST
//   C) no meaningful candidate match     → NEW_LISTING
async function generate({ candidates = [], submission = {}, scammer = null, listingId = null, userAgentId = null, signals = null, url = null, stats = {}, userProvidedPhone = null } = {}) {
  if (scammer?.is_scammer) return knownScammerVerdict(scammer)

  const banner = await rentalStatusBanner(listingId)

  // Enrich the USER's agent (always — we need to display who they submitted)
  const userAgent = userAgentId ? await enrichAgent(userAgentId) : null

  // Scammer-link safety check: if a voice/phone-linked agent is in the scammer
  // registry, the whole identity collapses to KNOWN_SCAMMER. (Kept as a safety
  // override only — we no longer emit a separate cross-platform verdict.)
  if (userAgentId && signals) {
    try {
      const linkage = await findLinkedAgents({ userAgentId, signals, candidates })
      if (linkage.hasScammerLink) return knownScammerVerdict(linkage.scammerEvidence)
    } catch (err) {
      const logger = require('../../utils/logger')
      logger.warn({ err: err.message }, 'identity-linker threw; continuing')
    }
  }

  // PROPERTY-LEVEL earliest-poster lookup. Compares THIS property's
  // fingerprints (image pHash, voice, audio, URL) against all prior submissions
  // to find the agent whose fingerprint timestamp predates the user's.
  // Excludes the user themselves so they don't get flagged as their own repost.
  let propertyOriginal = null
  if (signals) {
    try {
      const result = await findEarliestPoster({ url, signals, excludeAgentId: userAgentId })
      propertyOriginal = result.earliest
    } catch (err) {
      // Non-fatal — fall back to agent-level comparison below.
      const logger = require('../../utils/logger')
      logger.warn({ err: err.message }, 'earliest-poster lookup threw; using agent-level fallback')
    }
  }

  let verdict

  // PRIMARY DECISION: property-level original poster, if we found one earlier
  // than the user's submission on the SAME property fingerprint.
  if (propertyOriginal) {
    const enrichedOriginal = await enrichAgent(propertyOriginal.agent_id)
    if (enrichedOriginal) {
      const originalWithDate = {
        ...enrichedOriginal,
        // Override first_seen with the property-specific timestamp.
        first_seen: propertyOriginal.observed_at,
        first_seen_source: 'property_fingerprint',
        match_signal: propertyOriginal.signal
      }

      // CASE A vs CASE B hinges on the user-provided phone: if the agent the
      // user is checking carries the SAME phone as the earliest poster, they
      // are the original (just not yet recorded under this submission's id) —
      // so reveal everything for FREE. A DIFFERENT phone means the user is
      // looking at a re-poster → paywall the original's identity (CASE B).
      const phoneMatchesOriginal = userProvidedPhone &&
        (enrichedOriginal.phones || []).includes(userProvidedPhone)

      if (phoneMatchesOriginal) {
        verdict = verifiedOriginalVerdict({ userAgent: originalWithDate, submission, stats })
      } else {
        verdict = suspiciousRepostVerdict({ userAgent, originalPoster: originalWithDate, submission, stats })
      }
      if (banner) verdict.message = banner + verdict.message
      return verdict
    }
  }

  // SECONDARY: no property-level earlier poster found. Use agent-level
  // forensic match (top external candidate from candidate-finder) as a weaker
  // signal — they MAY be the original even if we can't tie them to this exact
  // property fingerprint yet.
  const externalCandidates = candidates.filter((c) => c.agent_id !== userAgentId)
  const topExternal = externalCandidates[0]

  // With strict matching, ANY external candidate is a strong-signal match. No
  // candidate → genuinely new (or only the user's own prior posts) → NEW_LISTING.
  if (!topExternal) {
    if (userAgent && userAgent.listings_count > 1) {
      verdict = verifiedOriginalVerdict({ userAgent, submission, stats })
    } else {
      verdict = newListingVerdict({ userAgent, submission, stats })
    }
  } else {
    const enrichedTop = { ...topExternal, ...(await enrichAgent(topExternal.agent_id) || {}) }

    // If the user-provided phone belongs to this matched agent, the source the
    // user is checking IS that agent — verified original, free full reveal.
    const phoneMatchesTop = userProvidedPhone && (enrichedTop.phones || []).includes(userProvidedPhone)

    const userFirst = userAgent?.first_seen ? new Date(userAgent.first_seen).getTime() : Infinity
    const otherFirst = enrichedTop.first_seen ? new Date(enrichedTop.first_seen).getTime() : Infinity

    if (phoneMatchesTop || userFirst <= otherFirst) {
      verdict = verifiedOriginalVerdict({ userAgent: phoneMatchesTop ? enrichedTop : userAgent, submission, stats })
    } else {
      verdict = suspiciousRepostVerdict({ userAgent, originalPoster: enrichedTop, submission, stats })
    }
  }

  if (banner) verdict.message = banner + verdict.message
  return verdict
}

// Whole days since a timestamp, or null when unknown.
function daysSince(date) {
  if (!date) return null
  const ms = Date.now() - new Date(date).getTime()
  if (!Number.isFinite(ms)) return null
  return Math.max(0, Math.floor(ms / 86400000))
}

function daysPhrase(date) {
  const d = daysSince(date)
  if (d == null) return 'recently'
  if (d === 0) return 'today'
  if (d === 1) return 'yesterday'
  return `${d} days ago`
}

// "@handle" when we have a real one, else null (caller omits the line).
function handleTag(agent) {
  if (!agent || agent.is_placeholder || !agent.primary_handle) return null
  return '@' + String(agent.primary_handle).replace(/^@/, '')
}

// CASE C — genuinely new. Show only what we actually have; never invent fields.
function newListingVerdict({ userAgent, submission }) {
  const tag = handleTag(userAgent)
  const phone = userAgent?.phones?.[0]
  const price = submission?.price ? NAIRA_DIRECT(submission.price) : null
  const location = submission?.location || null

  let body = '🆕 New listing — first time we’ve seen this.\n\n'
  if (tag) body += `Agent: ${tag}\n`
  body += `Phone: ${phone ? formatPhone(phone) : 'not detected'}\n`
  if (price) body += `Asking: ${price}\n`
  if (location) body += `Location: ${location}\n`
  body += '\nWe can’t verify yet. Inspect in person before paying.'

  return {
    verdict_type: 'NEW_LISTING',
    confidence: 0,
    requires_payment: false,
    agents: userAgent ? [userAgent] : [],
    message: body
  }
}

// VERIFIED ORIGINAL — the source the user is checking IS the earliest poster.
// Free, full (unmasked) details. Omit any field we don't have.
function verifiedOriginalVerdict({ userAgent, submission }) {
  const tag = handleTag(userAgent) || 'This agent'
  const phone = userAgent?.phones?.[0]
  const price = submission?.price ? NAIRA_DIRECT(submission.price)
    : (userAgent?.first_price ? NAIRA_DIRECT(userAgent.first_price) : null)
  const location = submission?.location || null
  const otherPlatforms = (userAgent?.platforms || [])
    .map((p) => PLATFORM_LABELS[p] || p).filter(Boolean)

  let body = '✅ Verified original poster\n\n'
  body += `${tag} first posted this property ${daysPhrase(userAgent?.first_seen)}.\n\n`
  body += `Phone: ${phone ? formatPhone(phone) : 'not detected'}\n`
  if (price) body += `Asking: ${price}\n`
  if (otherPlatforms.length) body += `Also on: ${otherPlatforms.join(', ')}\n`
  if (location) body += `Location: ${location}\n`
  body += '\nSafer to proceed. Still inspect in person.'

  return {
    verdict_type: 'VERIFIED_ORIGINAL',
    confidence: 95,
    requires_payment: false,
    agents: userAgent ? [userAgent] : [],
    message: body
  }
}

// SUSPICIOUS REPOSTER — someone else posted first. Lock the original's identity
// behind the paywall; show only the markup math to justify the unlock.
function suspiciousRepostVerdict({ userAgent, originalPoster, submission }) {
  const userTag = handleTag(userAgent) || 'this agent'
  const origPrice = originalPoster?.first_price || null
  const userSeenPrice = submission?.price || null
  const markup = (origPrice && userSeenPrice) ? userSeenPrice - origPrice : null

  let body = '⚠️ Possible scam\n\n'
  body += `The agent you’re checking (${userTag}) is NOT the original poster.\n\n`
  body += 'Original poster:\n'
  body += '   Name: [locked]\n'
  body += '   Phone: [locked]\n'
  body += `   First posted: ${daysPhrase(originalPoster?.first_seen)}`
  body += origPrice ? ` at ${NAIRA_DIRECT(origPrice)}\n` : '\n'
  if (userSeenPrice) body += `The agent you’re checking is asking ${NAIRA_DIRECT(userSeenPrice)}\n`
  if (markup && markup > 0) body += `Markup: ${NAIRA_DIRECT(markup)}\n`
  body += `\n🔓 Reveal original details for ${NAIRA(env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO)}\n`
  body += 'Reply REVEAL to pay'

  return {
    verdict_type: 'SUSPICIOUS_REPOST',
    confidence: Math.min(95, Math.max(30, originalPoster?.score || 60)),
    requires_payment: true,
    unlock_price_kobo: env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO,
    agents: [originalPoster, userAgent].filter(Boolean),
    message: body
  }
}

module.exports = {
  generate,
  revealMessage,
  // exported for tests
  strongMatchVerdict,
  multiAgentVerdict,
  weakSignalVerdict,
  noMatchVerdict,
  knownScammerVerdict,
  verifiedOriginalVerdict,
  suspiciousRepostVerdict,
  newListingVerdict
}
