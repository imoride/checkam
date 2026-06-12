'use strict'

const supabase = require('../config/supabase')
const wa = require('../services/messaging/whatsapp-send')
const session = require('../services/messaging/session')

async function processFollowUp(job) {
  const { submission_id, user_phone } = job.data
  const { data: submission } = await supabase
    .from('submissions')
    .select('id, follow_up_sent, raw_content, source_url')
    .eq('id', submission_id)
    .maybeSingle()
  if (!submission || submission.follow_up_sent) return

  await session.patch(user_phone, { flow: 'follow_up', step: 'awaiting_response', submission_id })
  await wa.safeSend(
    wa.sendList,
    user_phone,
    'Hi! Yesterday you revealed a listing on CheckAm. How did the inspection go?',
    [
      {
        title: 'Inspection outcome',
        rows: [
          { id: `fu:${submission_id}:got_house`, title: '✅ Got the house', description: 'Inspection was real' },
          { id: `fu:${submission_id}:considering`, title: '🤔 Still considering', description: 'Inspection went OK' },
          { id: `fu:${submission_id}:already_rented`, title: '🚫 Already rented out', description: 'House gone before I arrived' },
          { id: `fu:${submission_id}:was_scam`, title: '⚠️ It was a scam', description: 'Report the agent' }
        ]
      }
    ],
    'Choose'
  )

  await supabase.from('submissions').update({ follow_up_sent: true }).eq('id', submission_id)
}

module.exports = { processFollowUp }
