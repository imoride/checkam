'use strict'

// Reveal-handler: invoked by the Paystack webhook after charge.success.
// Sends the unmasked agent details and schedules the 24h follow-up.
// (File kept at the old path so existing imports keep working; functions renamed
// to reveal-* internally. The Paystack webhook route still calls unlockSubmission
// — alias preserved at module.exports.)

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')
const wa = require('../messaging/whatsapp-send')
const { revealMessage } = require('../matching/verdict-generator')
const { scheduleFollowUp } = require('../../queues')

async function revealSubmission({ submission_id, reference, user_phone, amount_kobo }) {
  const { data: submission, error } = await supabase
    .from('submissions')
    .update({ paid_unlock: true, paystack_reference: reference })
    .eq('id', submission_id)
    .select('candidates, verdict_type, matched_agent_id')
    .single()
  if (error) {
    logger.error({ err: error.message, submission_id }, 'failed to mark submission paid')
    return false
  }

  const naira = `₦${Math.round((amount_kobo || 0) / 100).toLocaleString('en-NG')}`
  await wa.safeSend(wa.sendText, user_phone,
    `✅ PAYMENT CONFIRMED\n\nThank you. ${naira} received. Sending you the full details now...`)

  const agents = await resolveRevealedAgents(submission)
  await wa.safeSend(wa.sendText, user_phone, revealMessage(agents))

  await supabase.from('audit_log').insert({
    action: 'REVEAL_DELIVERED',
    target: submission_id,
    metadata: { reference, amount_kobo, kind: 'detect' }
  })

  // 24h follow-up for rental status tracking (v3 spec).
  await scheduleFollowUp({ submission_id, user_phone })
  return true
}

async function resolveRevealedAgents(submission) {
  const agentIds = []
  if (submission.matched_agent_id) agentIds.push(submission.matched_agent_id)
  for (const c of submission.candidates || []) if (c.agent_id) agentIds.push(c.agent_id)

  const unique = [...new Set(agentIds)]
  if (!unique.length) return []

  const [{ data: agents }, { data: phones }, { data: listings }] = await Promise.all([
    supabase.from('agents').select('id, display_name, primary_handle, trust_score, status, first_seen_at').in('id', unique),
    supabase.from('agent_phones').select('agent_id, phone_e164').in('agent_id', unique),
    supabase.from('listings').select('agent_id, source_platform, first_seen_at, price_naira').in('agent_id', unique).order('first_seen_at', { ascending: true })
  ])

  return (agents || []).map((a) => {
    const myListings = (listings || []).filter((l) => l.agent_id === a.id)
    return {
      agent_id: a.id,
      name: a.display_name || a.primary_handle || 'Unnamed agent',
      phones: (phones || []).filter((p) => p.agent_id === a.id).map((p) => p.phone_e164),
      platforms: [...new Set(myListings.map((l) => l.source_platform).filter(Boolean))],
      trust_score: a.trust_score,
      first_seen: myListings[0]?.first_seen_at || a.first_seen_at,
      first_price: myListings[0]?.price_naira
    }
  })
}

async function revealFindSearch({ search_id, reference, user_phone }) {
  await supabase
    .from('area_searches')
    .update({ paid_unlock: true, paystack_reference: reference })
    .eq('id', search_id)

  await supabase.from('audit_log').insert({
    action: 'FIND_REVEAL_DELIVERED',
    target: search_id,
    metadata: { reference }
  })
  try {
    const { buildUnlockedList } = require('../find/find-search')
    const message = await buildUnlockedList(search_id)
    await wa.safeSend(wa.sendText, user_phone, message)
  } catch (err) {
    logger.error({ err: err.message, search_id }, 'find unlock list build failed')
    await wa.safeSend(wa.sendText, user_phone,
      '🔓 Payment received but agent list build failed. Reply AGENTS to retry.')
  }
}

module.exports = {
  // new names
  revealSubmission,
  revealFindSearch,
  // legacy aliases — keep the existing webhook handler working without churn
  unlockSubmission: revealSubmission,
  unlockFindSearch: revealFindSearch
}
