'use strict'

// Trust score — turns the forensic signals we already collect into a single
// 0-100 number per agent. Used by the verdict to show a tier label and to
// answer "is this a verified agent" without the user having to read every
// signal individually.
//
// Formula (locked in via product review):
//   Base 50, positives add, negatives subtract, clamp to 0-100.
//   Known scammer voice match forces score to 0.

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')

const BASE = 50

// Tier bands → matches the WhatsApp copy and admin dashboard color groupings.
const TIERS = [
  { min: 90, key: 'fully_verified', emoji: '🟢', label: 'Fully verified' },
  { min: 70, key: 'verified',       emoji: '🟡', label: 'Verified' },
  { min: 50, key: 'unverified',     emoji: '⚪', label: 'Unverified' },
  { min: 30, key: 'caution',        emoji: '🟠', label: 'Caution' },
  { min: 1,  key: 'high_risk',      emoji: '🔴', label: 'High risk' },
  { min: 0,  key: 'scammer',        emoji: '⛔', label: 'Scammer' }
]

function tier(score) {
  if (score === 0) return TIERS.find((t) => t.key === 'scammer')
  for (const t of TIERS) if (score >= t.min) return t
  return TIERS.at(-1)
}

// Compute trust score for a single agent.
//   inputs.agent_id      — required
//   inputs.signals       — forensics output for THIS submission (optional)
//   inputs.scammer       — output of scammerCheck.checkVoice (optional)
//   inputs.linkage       — output of findLinkedAgents (optional)
async function compute({ agent_id, signals = null, scammer = null, linkage = null } = {}) {
  if (!agent_id) return { score: BASE, tier: tier(BASE), breakdown: [] }

  // Hard override: scammer voice match -> score 0.
  if (scammer?.is_scammer) {
    return {
      score: 0,
      tier: tier(0),
      breakdown: [{ kind: 'scammer_voice_match', delta: -100, note: `cosine ${scammer.confidence}` }]
    }
  }

  const breakdown = []
  let score = BASE
  breakdown.push({ kind: 'base', delta: BASE, note: 'starting score' })

  const [{ data: agent }, { data: listings }, { data: phones }] = await Promise.all([
    supabase.from('agents')
      .select('primary_handle, primary_platform, first_seen_at, status')
      .eq('id', agent_id).single(),
    supabase.from('listings')
      .select('id, source_platform').eq('agent_id', agent_id),
    supabase.from('agent_phones')
      .select('phone_e164').eq('agent_id', agent_id)
  ])

  if (!agent) return { score: BASE, tier: tier(BASE), breakdown }

  // -- POSITIVE SIGNALS ---------------------------------------------------

  // Cross-platform handle confirmed (active on 2+ platforms with same handle).
  const platformsActive = new Set((listings || []).map((l) => l.source_platform).filter(Boolean))
  const handleHits = signals?.cross_platform?.value?.platforms
    ? Object.values(signals.cross_platform.value.platforms).filter((p) => p.found && !p.source).length
    : 0
  if (handleHits >= 1 && agent.primary_handle && !agent.primary_handle.startsWith('__url:')) {
    score += 15
    breakdown.push({ kind: 'cross_platform_handle', delta: +15, note: `confirmed on ${handleHits} other platform(s)` })
  }

  // VERIFIED_CROSS_PLATFORM linkage (any shared phone / voice / cross-handle).
  if (linkage?.linkedAgents?.length > 0) {
    score += 15
    breakdown.push({ kind: 'cross_platform_identity', delta: +15, note: `linked to ${linkage.linkedAgents.length} other agent(s)` })
  }

  // Listings volume.
  const listingsCount = listings?.length || 0
  if (listingsCount >= 5) {
    score += 10
    breakdown.push({ kind: 'listings_5plus', delta: +10, note: `${listingsCount} listings` })
  }
  if (listingsCount >= 20) {
    score += 5
    breakdown.push({ kind: 'listings_20plus', delta: +5, note: `${listingsCount} listings (heavy operator)` })
  }

  // Account age.
  if (agent.first_seen_at) {
    const ageDays = (Date.now() - new Date(agent.first_seen_at).getTime()) / 86400000
    if (ageDays >= 90) {
      score += 10
      breakdown.push({ kind: 'age_90d', delta: +10, note: `${Math.floor(ageDays)} days on CheckAm` })
    }
    if (ageDays < 14 && handleHits === 0 && !linkage?.linkedAgents?.length) {
      score -= 10
      breakdown.push({ kind: 'fresh_and_lonely', delta: -10, note: `${Math.floor(ageDays)} days old with no cross-platform signal` })
    }
  }

  // Profile pic + bio present.
  const account = signals?.account_metadata?.value
  if (account?.has_profile_pic && account?.bio) {
    score += 5
    breakdown.push({ kind: 'real_profile', delta: +5, note: 'has profile pic and bio' })
  }

  // At least one phone extracted.
  if ((phones || []).length > 0) {
    score += 5
    breakdown.push({ kind: 'phone_available', delta: +5, note: `${phones.length} phone(s)` })
  }

  // -- NEGATIVE SIGNALS ---------------------------------------------------

  // Scam reports against this agent's phones.
  const phoneList = (phones || []).map((p) => p.phone_e164).filter(Boolean)
  let scamReportCount = 0
  if (phoneList.length) {
    const { count } = await supabase
      .from('scam_incidents')
      .select('id', { count: 'exact', head: true })
      .in('scammer_phone', phoneList)
    scamReportCount = count || 0
  }
  if (scamReportCount > 0) {
    const delta = -50 * Math.min(scamReportCount, 2)
    score += delta
    breakdown.push({ kind: 'scam_reports', delta, note: `${scamReportCount} report(s) against linked phone` })
  }

  // Throwaway profile pattern.
  const isThrowaway =
    account?.has_profile_pic === false ||
    (account?.follower_count != null && account?.follower_count < 10 &&
     account?.post_count != null && account?.post_count < 5)
  if (isThrowaway) {
    score -= 15
    breakdown.push({ kind: 'throwaway_profile', delta: -15, note: 'no pic, low followers, low posts' })
  }

  // Placeholder agent — we never extracted a real handle for them.
  if (agent.primary_handle?.startsWith('__url:')) {
    score -= 20
    breakdown.push({ kind: 'placeholder_handle', delta: -20, note: 'no real handle extracted' })
  }

  // Explicit FLAGGED status from admin.
  if (agent.status === 'flagged') {
    score -= 30
    breakdown.push({ kind: 'admin_flagged', delta: -30, note: 'admin-flagged' })
  }

  // Clamp.
  score = Math.max(0, Math.min(100, score))
  return { score, tier: tier(score), breakdown }
}

// Persist a computed score to the agents table.
async function persistScore(agent_id, score) {
  if (!agent_id || !Number.isFinite(score)) return
  const { error } = await supabase
    .from('agents')
    .update({ trust_score: score })
    .eq('id', agent_id)
  if (error) {
    logger.warn({ err: error.message, agent_id }, 'trust score persist failed')
  }
}

// Convenience: compute and persist in one call. Returns the computed result.
async function computeAndPersist(inputs) {
  const result = await compute(inputs)
  await persistScore(inputs.agent_id, result.score)
  logger.info({
    agent_id: inputs.agent_id,
    score: result.score,
    tier: result.tier.key,
    breakdown: result.breakdown.map((b) => `${b.kind}=${b.delta}`).join(',')
  }, 'trust score computed')
  return result
}

module.exports = { compute, persistScore, computeAndPersist, tier, TIERS, BASE }
