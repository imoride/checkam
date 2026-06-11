'use strict'

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')
const wa = require('../messaging/whatsapp-send')

async function unlockSubmission({ submission_id, reference, user_phone, amount_kobo }) {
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

  const contacts = await resolveUnlockContacts(submission)
  const body = formatUnlockMessage(submission, contacts)
  await wa.safeSend(wa.sendText, user_phone, body)

  await supabase.from('audit_log').insert({
    action: 'UNLOCK_DELIVERED',
    target: submission_id,
    metadata: { reference, amount_kobo, kind: 'detect' }
  })
  return true
}

async function resolveUnlockContacts(submission) {
  const agentIds = []
  if (submission.matched_agent_id) agentIds.push(submission.matched_agent_id)
  for (const c of submission.candidates || []) if (c.agent_id) agentIds.push(c.agent_id)

  if (!agentIds.length) return []

  const [{ data: agents }, { data: phones }] = await Promise.all([
    supabase.from('agents').select('id, display_name, primary_handle, primary_platform, trust_score, status').in('id', agentIds),
    supabase.from('agent_phones').select('agent_id, phone_e164').in('agent_id', agentIds)
  ])

  return (agents || []).map((a) => ({
    ...a,
    phones: (phones || []).filter((p) => p.agent_id === a.id).map((p) => p.phone_e164)
  }))
}

function formatUnlockMessage(submission, contacts) {
  if (!contacts.length) {
    return '🔓 Unlock processed, but no verified contact details are linked to this match yet.\nWe will follow up as soon as we have them.'
  }
  const lines = contacts.map((c, i) => {
    const phones = c.phones.length ? c.phones.join(', ') : '—'
    return `${i + 1}. ${c.display_name || c.primary_handle || 'Unnamed agent'}\n` +
           `   📞 ${phones}\n` +
           `   📍 Platform: ${c.primary_platform || 'unknown'}\n` +
           `   🛡️ Trust score: ${c.trust_score ?? 'n/a'}`
  }).join('\n\n')

  return (
    '🔓 UNLOCK SUCCESSFUL\n\n' +
    lines + '\n\n' +
    '⚠️ SAFETY REMINDERS:\n' +
    '✓ Inspect in person, in daylight\n' +
    '✓ Bring someone with you\n' +
    '✓ Confirm THIS specific unit is available\n' +
    '✓ Never pay deposit before meeting landlord\n\n' +
    'After your inspection I will follow up to ask how it went.'
  )
}

async function unlockFindSearch({ search_id, reference, user_phone }) {
  await supabase
    .from('area_searches')
    .update({ paid_unlock: true, paystack_reference: reference })
    .eq('id', search_id)

  await supabase.from('audit_log').insert({
    action: 'FIND_UNLOCK_DELIVERED',
    target: search_id,
    metadata: { reference }
  })
  // Find unlock message is composed by the Find flow handler when it consumes this state.
  await wa.safeSend(
    wa.sendText,
    user_phone,
    '🔓 Area unlock successful. Send the word AGENTS to get the full list.'
  )
}

module.exports = { unlockSubmission, unlockFindSearch, formatUnlockMessage }
