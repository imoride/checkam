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

  // CROSS-PLATFORM IDENTITY check — does the user share a phone / voice / handle
  // with any other agent in the DB? If so they're the same operator across
  // platforms, NOT a re-poster. Fires BEFORE the property-level repost check.
  let linkage = { linkedAgents: [], hasScammerLink: false, scammerEvidence: null }
  if (userAgentId && signals) {
    try {
      linkage = await findLinkedAgents({ userAgentId, signals, candidates })
    } catch (err) {
      const logger = require('../../utils/logger')
      logger.warn({ err: err.message }, 'identity-linker threw; falling through to repost logic')
    }
  }

  // Scammer override: if any linked agent matches the scammer voice registry,
  // the whole identity is scammer regardless of cross-platform legitimacy.
  if (linkage.hasScammerLink) {
    return knownScammerVerdict(linkage.scammerEvidence)
  }

  if (linkage.linkedAgents.length > 0) {
    const enrichedLinks = (await Promise.all(
      linkage.linkedAgents.map((l) => enrichAgent(l.agent_id))
    )).filter(Boolean)
    let verdict = verifiedCrossPlatformVerdict({
      userAgent,
      linkedAgents: enrichedLinks,
      linkEvidence: linkage.linkedAgents,
      sharedPhone: linkage.primarySharedPhone,
      submission,
      stats
    })
    if (banner) verdict.message = banner + verdict.message
    return verdict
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

  if (!topExternal || topExternal.score < 30) {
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

// Unmasked, full-detail block for a verified-legitimate agent. Used by the FREE
// CASE A / cross-platform verdicts — we never charge a user to confirm they are
// already talking to the right (original) person.
function fullDetailsBlock(agent) {
  if (!agent || agent.is_placeholder) {
    return (
      '📌 Original Poster:\n' +
      '   Agent: Unidentified (no handle could be extracted)\n' +
      '   Platform: WhatsApp (forwarded)\n'
    )
  }
  const platforms = agent.platforms?.length ? platformsLine(agent.platforms) : 'unknown platform'
  const phone = agent.phones?.[0] ? formatPhone(agent.phones[0]) : '—'
  const extraPhones = (agent.phones || []).slice(1)
  const score = Number.isFinite(agent.trust_score) ? agent.trust_score : null
  return (
    '📌 Verified Original Poster:\n' +
    `   👤 Name: ${agent.name}\n` +
    `   📞 Phone: ${phone}\n` +
    (extraPhones.length ? `   📞 Also: ${extraPhones.map(formatPhone).join(', ')}\n` : '') +
    (agent.primary_handle ? `   🔗 Handle: @${agent.primary_handle}\n` : '') +
    `   📍 Platform: ${platforms}\n` +
    (agent.first_seen ? `   📅 First seen: ${relativeDate(agent.first_seen)}\n` : '') +
    (agent.first_price ? `   💰 Original price: ${NAIRA_DIRECT(agent.first_price)}\n` : '') +
    (score != null ? `   🛡️ Trust score: ${score}/100 ${trustTier(score).emoji} ${trustTier(score).label}\n` : '')
  )
}

// CASE A: the source the user is checking IS the original / earliest poster.
// FREE full reveal — no paywall. We only charge to expose a DIFFERENT person.
function verifiedOriginalVerdict({ userAgent, submission, stats = {} }) {
  const body =
    '🔍 PROPERTY SOURCE REPORT\n\n' +
    'Confidence: 95% — Verified Original\n\n' +
    signalsBlock(stats) + '\n' +
    fullDetailsBlock(userAgent) + '\n' +
    '📊 Source Chain: Original posting — no re-posters ahead of this source\n\n' +
    priceBlock(submission) +
    '\n✅ This is the original poster. Full details shown above — no charge.\n' +
    '   Safer to proceed, but still verify in person before paying anything.\n\n' +
    '🛡️ SAFETY:\n' +
    '✓ Inspect in daylight\n' +
    '✓ Bring someone with you\n' +
    '✓ Never pay deposit before meeting landlord\n\n' +
    '━━━━━━━━━━━━━━━━━━\n' +
    '🔙 Reply MENU to return'

  return {
    verdict_type: 'VERIFIED_ORIGINAL',
    confidence: 95,
    requires_payment: false,
    agents: userAgent ? [userAgent] : [],
    message: body
  }
}

// CASE B: user-submitted agent posted AFTER somebody else — likely re-poster.
function suspiciousRepostVerdict({ userAgent, originalPoster, submission, stats = {} }) {
  const origFirstLabel = originalPoster?.first_seen_source === 'platform' ? 'on platform'
    : (originalPoster?.first_seen_source === 'property_fingerprint' ? 'in our records' : 'on CheckAm')
  const origFirst = originalPoster?.first_seen ? relativeDate(originalPoster.first_seen) : 'earlier'
  const origPlatforms = originalPoster?.platforms?.length ? platformsLine(originalPoster.platforms) : 'unknown platform'
  const origPrice = originalPoster?.first_price ? NAIRA_DIRECT(originalPoster.first_price) : 'unknown'
  const userPrice = submission?.price ? NAIRA_DIRECT(submission.price) : null
  const markup = (originalPoster?.first_price && submission?.price)
    ? submission.price - originalPoster.first_price
    : null
  const confidence = Math.min(95, Math.max(30, originalPoster?.score || 60))

  // Mask only real handles — placeholder labels already generic.
  const origTag = originalPoster?.is_placeholder ? 'Unidentified source' : maskName(originalPoster?.name || 'another agent')
  const userTag = userAgent?.is_placeholder ? 'this (unverified) source' : maskName(userAgent?.name || 'this agent')

  const chainDepth = stats.chainDepth || 2
  const origTrustLine = Number.isFinite(originalPoster?.trust_score)
    ? `   🛡️ Trust score: ${originalPoster.trust_score}/100 ${trustTier(originalPoster.trust_score).emoji}\n`
    : ''

  let sourceBlock =
    '📌 Earliest Known Source:\n' +
    `   Agent: ${origTag}\n` +
    `   Platform: ${origPlatforms}\n` +
    `   First seen ${origFirstLabel}: ${origFirst}\n` +
    `   Phone: ${maskPhone(originalPoster?.phones?.[0])}\n` +
    (originalPoster?.first_price ? `   Original price: ${origPrice}\n` : '') +
    origTrustLine

  let chainLine = `📊 Source Chain: ${chainDepth} account${chainDepth !== 1 ? 's' : ''} posted this property\n`
  chainLine += `   ↳ Re-posted by: ${userTag} (this source)\n`
  if (markup && markup > 0) {
    chainLine += `   ↳ Markup above original: ${NAIRA_DIRECT(markup)}\n`
  }

  const body =
    '🔍 PROPERTY SOURCE REPORT\n\n' +
    `Confidence: ${confidence}%\n\n` +
    `⚠️ The agent you're checking is likely NOT the original poster.\n\n` +
    signalsBlock(stats) + '\n' +
    sourceBlock + '\n' +
    chainLine + '\n' +
    (userPrice ? `💰 Price you were shown: ${userPrice}\n\n` : '') +
    'The real original poster is hidden above. Re-posters often inflate prices or never deliver — deal with the original instead.\n\n' +
    '━━━━━━━━━━━━━━━━━━\n' +
    `🔓 Pay ${NAIRA(env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO)} to reveal the ORIGINAL poster's name, phone & handles: Reply REVEAL\n` +
    '🔙 Reply MENU to return'

  return {
    verdict_type: 'SUSPICIOUS_REPOST',
    confidence,
    requires_payment: true,
    unlock_price_kobo: env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO,
    agents: [originalPoster, userAgent].filter(Boolean),
    message: body
  }
}

// CASE C: nothing earlier in our DB. Either truly first or first to reach us.
function newListingVerdict({ userAgent, submission, stats = {} }) {
  const isPlaceholder = !userAgent || userAgent.is_placeholder
  const platforms = userAgent?.platforms?.length ? platformsLine(userAgent.platforms) : 'WhatsApp (forwarded)'
  const agentLabel = isPlaceholder ? 'Unidentified (no handle extracted)' : maskName(userAgent.name)

  const sourceBlock =
    '📌 Source:\n' +
    `   Agent: ${agentLabel}\n` +
    `   Platform: ${platforms}\n` +
    '   First seen: today\n'

  const body =
    '🔍 PROPERTY SOURCE REPORT\n\n' +
    'Confidence: —\n\n' +
    signalsBlock(stats) + '\n' +
    sourceBlock + '\n' +
    '📊 Source Chain: No prior history\n\n' +
    priceBlock(submission) +
    '\n✅ No repost history found. May be a genuine first listing or one that only circulated privately.\n' +
    "   Saved fingerprint — if anyone else posts this property, I'll detect them.\n\n" +
    '🛡️ SAFETY:\n' +
    '✓ Inspect in person, in daylight\n' +
    '✓ Bring someone with you\n' +
    '✓ Never pay deposit before meeting landlord\n' +
    "✓ Verify landlord's identity matches deed\n\n" +
    'Reply REPORT if you confirm this is a scam.\n' +
    '🔙 Reply MENU to return'

  return {
    verdict_type: 'NEW_LISTING',
    confidence: 0,
    requires_payment: false,
    agents: userAgent ? [userAgent] : [],
    message: body
  }
}

// VERIFIED_CROSS_PLATFORM — user agent + N linked agents are the same human
// operating across IG/TikTok/X/FB. Show every handle/platform tuple so the
// reader can recognise the multi-account pattern as legitimate, not as a
// re-poster relationship.
function verifiedCrossPlatformVerdict({ userAgent, linkedAgents = [], linkEvidence = [], sharedPhone, submission, stats = {} }) {
  // Build the bullet list. Prefer the user's first slot, then the linked
  // agents sorted by earliest first_seen so the senior account leads.
  const everyone = [userAgent, ...linkedAgents].filter(Boolean)
  const seen = new Set()
  const uniqueAgents = []
  for (const a of everyone) {
    if (!a?.agent_id || seen.has(a.agent_id)) continue
    seen.add(a.agent_id)
    uniqueAgents.push(a)
  }
  uniqueAgents.sort((a, b) => {
    const ta = a.first_seen ? new Date(a.first_seen).getTime() : Infinity
    const tb = b.first_seen ? new Date(b.first_seen).getTime() : Infinity
    return ta - tb
  })

  const bullets = uniqueAgents.map((a) => {
    if (a.is_placeholder || !a.name) {
      return `   • unverified source on ${PLATFORM_LABELS[(a.platforms || [])[0]] || (a.platforms || [])[0] || 'this platform'}`
    }
    const handle = maskName(a.name)
    const platform = PLATFORM_LABELS[(a.platforms || [])[0]] || (a.platforms || [])[0]
    return `   • ${handle}${platform ? ` (${platform})` : ''}`
  }).join('\n')

  // Pick the most-evidenced signal as the headline justification.
  const signalCounts = {}
  for (const link of linkEvidence) {
    for (const e of link.evidence || []) {
      signalCounts[e.signal] = (signalCounts[e.signal] || 0) + 1
    }
  }
  let proofLine
  if (sharedPhone) {
    proofLine = `📞 Same phone confirmed: ${maskPhone(sharedPhone)}`
  } else if (signalCounts.cross_platform_handle) {
    proofLine = '🔗 Same handle confirmed across platforms'
  } else if (signalCounts.voice_strict) {
    proofLine = '🎙️ Same voice fingerprint confirmed'
  } else if (signalCounts.voice_writing_combo) {
    proofLine = '🎙️ Voice + writing-style match confirmed'
  } else {
    proofLine = '🔗 Same identity confirmed across platforms'
  }

  const firstSeen = userAgent?.first_seen ? relativeDate(userAgent.first_seen) : 'today'
  const firstSeenLabel = userAgent?.first_seen_source === 'platform' ? 'on platform' : 'on CheckAm'

  // Aggregate trust score = min(all linked agents). If ALL linked agents are
  // >=90 the verdict gets a "fully verified" stamp.
  const allTrusts = uniqueAgents.map((a) => a.trust_score).filter(Number.isFinite)
  const minTrust = allTrusts.length ? Math.min(...allTrusts) : null
  const trustLine = minTrust != null
    ? `🛡️ Trust score: ${minTrust}/100 — ${trustTier(minTrust).emoji} ${trustTier(minTrust).label}\n`
    : ''
  const fullyStamp = minTrust != null && minTrust >= 90
    ? '\n✅ Verified across all linked platforms.\n'
    : ''

  const body =
    '🔍 PROPERTY SOURCE REPORT\n\n' +
    'Confidence: 95%\n\n' +
    signalsBlock(stats) + '\n' +
    '📌 Earliest Known Source:\n' +
    `   ${proofLine}\n` +
    `   First seen ${firstSeenLabel}: ${firstSeen}\n` +
    trustLine +
    '\n📊 Source Chain: Same operator across platforms\n' +
    bullets + '\n\n' +
    priceBlock(submission) +
    fullyStamp +
    '\n✅ This is the same operator on multiple platforms — not a re-poster. Safer to proceed.\n\n' +
    fullDetailsBlock(uniqueAgents[0]) + '\n' +
    '🛡️ SAFETY:\n' +
    '✓ Inspect in daylight\n' +
    '✓ Bring someone with you\n' +
    '✓ Never pay deposit before meeting landlord\n\n' +
    '━━━━━━━━━━━━━━━━━━\n' +
    '🔙 Reply MENU to return'

  return {
    verdict_type: 'VERIFIED_CROSS_PLATFORM',
    confidence: 95,
    requires_payment: false,
    agents: uniqueAgents,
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
  verifiedCrossPlatformVerdict,
  verifiedOriginalVerdict,
  suspiciousRepostVerdict,
  newListingVerdict
}
