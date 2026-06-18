'use strict'

const supabase = require('../../config/supabase')
const env = require('../../config/env')
const { appendFooter } = require('../messaging/navigation')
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
    !!agent?.primary_handle?.startsWith('__') ||   // __url: / __media: / __phone:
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

// ---------- Verification-engine verdict rendering ----------
// The verification-engine decides the verdict TYPE (VERIFIED / STOLEN_LISTING /
// UNVERIFIED) from the phone-vs-media layers. This renders the WhatsApp message
// for that decision. We only ever display fields we actually have — never
// invent a phone, price, or location.
async function renderVerificationVerdict({ type, ownerAgentId = null, submittedPhone = null, submission = {}, listingPhones = [], ownerHandle: ownerHandleStr = null } = {}) {
  const owner = ownerAgentId ? await enrichAgent(ownerAgentId) : null
  const ctx = { owner, submittedPhone, submission, listingPhones, ownerHandleStr }
  if (type === 'VERIFIED') return verifiedVerdict(ctx)
  if (type === 'MISMATCH') return mismatchVerdict(ctx)
  if (type === 'STOLEN_LISTING') return stolenListingVerdict({ owner, submission })
  return unverifiedVerdict(ctx)
}

// Display label for the owner — prefer the scraped handle, never a synthetic key.
function ownerLabel({ ownerHandleStr, owner }) {
  if (ownerHandleStr && !ownerHandleStr.startsWith('__')) return '@' + String(ownerHandleStr).replace(/^@/, '')
  const h = owner?.primary_handle
  if (h && !h.startsWith('__')) return '@' + h.replace(/^@/, '')
  if (owner?.display_name && !/: unverified$/i.test(owner.display_name) && !owner.display_name.startsWith('__')) {
    return owner.display_name
  }
  return null
}

// VERIFIED — the number the user gave is genuinely ON the listing.
function verifiedVerdict({ owner, submittedPhone, submission, listingPhones, ownerHandleStr }) {
  const tag = ownerLabel({ ownerHandleStr, owner })
  const phone = submittedPhone || listingPhones?.[0]
  const price = submission?.price ? NAIRA_DIRECT(submission.price) : null
  const location = submission?.location || null

  let body = '✅ Verified\n\n'
  body += 'The number you gave is the same number on this listing.\n\n'
  if (tag) body += `👤 Owner: ${tag}\n`
  body += `📞 Phone: ${phone ? formatPhone(phone) : 'not detected'}\n`
  if (price) body += `💰 Asking: ${price}\n`
  if (location) body += `📍 Location: ${location}\n`
  body += '\nSafer to proceed. Still inspect in person before paying.'

  return { verdict_type: 'VERIFIED', confidence: 95, requires_payment: false, agents: owner ? [owner] : [], message: body }
}

// MISMATCH — the listing HAS a number, but NOT the one the user gave. This is
// the exact warning that was missing: tell them, and show the REAL contact
// (which is public on the post anyway, so no paywall).
function mismatchVerdict({ owner, submittedPhone, submission, listingPhones, ownerHandleStr }) {
  const tag = ownerLabel({ ownerHandleStr, owner })
  const real = (listingPhones || []).filter(Boolean)
  const price = submission?.price ? NAIRA_DIRECT(submission.price) : null

  let body = '⚠️ This number does NOT match the listing\n\n'
  body += `The number you gave: ${submittedPhone ? formatPhone(submittedPhone) : '(none)'}\n\n`
  body += 'But the number on this post is:\n'
  for (const p of real.slice(0, 3)) body += `📞 ${formatPhone(p)}\n`
  if (tag) body += `👤 ${tag}\n`
  if (price) body += `💰 Asking: ${price}\n`
  body += '\nBe careful — whoever gave you that number did NOT post this house. '
  body += 'Only deal with the number on the post, and always inspect in person before paying.'

  return { verdict_type: 'MISMATCH', confidence: 80, requires_payment: false, agents: owner ? [owner] : [], message: body }
}

// UNVERIFIED — no number could be read from the listing, so nothing to compare.
function unverifiedVerdict({ submittedPhone, owner, submission, ownerHandleStr }) {
  const tag = ownerLabel({ ownerHandleStr, owner })
  const price = submission?.price ? NAIRA_DIRECT(submission.price) : null
  const location = submission?.location || null

  let body = '🆕 Could not verify\n\n'
  body += 'I could not find any way to identify who posted this — no link, no phone number written on it, and no clear voice. '
  body += 'So I cannot confirm the number you gave belongs to the real owner.\n\n'
  body += `The number you gave: ${submittedPhone ? formatPhone(submittedPhone) : 'not detected'} — NOT confirmed\n`
  if (tag) body += `👤 Poster: ${tag}\n`
  if (price) body += `💰 Asking: ${price}\n`
  if (location) body += `📍 Location: ${location}\n`
  body += '\nBe very careful. Ask the agent for their social media page or a post with their number on it, '
  body += 'and always inspect the house in person and meet the owner before paying anything.'

  return { verdict_type: 'UNVERIFIED', confidence: 0, requires_payment: false, agents: owner ? [owner] : [], message: body }
}

// STOLEN_LISTING — the media belongs to a DIFFERENT, known owner. Lock them.
function stolenListingVerdict({ owner, submission }) {
  const origPrice = owner?.first_price || null
  const userSeenPrice = submission?.price || null
  const markup = (origPrice && userSeenPrice) ? userSeenPrice - origPrice : null

  let body = '⚠️ Possible stolen listing\n\n'
  body += 'The phone you gave is NOT the owner of this listing.\n\n'
  body += 'Original owner:\n'
  body += '   Name: [locked]\n'
  body += '   Phone: [locked]\n'
  body += `   First posted: ${daysPhrase(owner?.first_seen)}`
  body += origPrice ? ` at ${NAIRA_DIRECT(origPrice)}\n` : '\n'
  if (userSeenPrice) body += `You were shown: ${NAIRA_DIRECT(userSeenPrice)}\n`
  if (markup && markup > 0) body += `Markup: ${NAIRA_DIRECT(markup)}\n`
  body += `\n🔓 Reveal the real owner for ${NAIRA(env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO)}\n`
  body += 'Reply REVEAL to pay'

  return {
    verdict_type: 'STOLEN_LISTING',
    confidence: 90,
    requires_payment: true,
    unlock_price_kobo: env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO,
    agents: owner ? [owner] : [],
    message: body
  }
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

module.exports = {
  renderVerificationVerdict,
  revealMessage,
  // exported for tests
  strongMatchVerdict,
  multiAgentVerdict,
  weakSignalVerdict,
  noMatchVerdict,
  knownScammerVerdict,
  verifiedVerdict,
  mismatchVerdict,
  stolenListingVerdict,
  unverifiedVerdict
}
