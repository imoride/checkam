'use strict'

const supabase = require('../../config/supabase')

// Network signal: how does this account/handle connect to people already in
// our database? Shared phone, comment graph, tagged mutuals, repost partners.
// For Phase 2 we implement the cheap query: "does any phone we just extracted
// appear on a different agent in our DB already?" That single check kills
// most middleman re-postings.
async function extract({ phones = [], handle, platform } = {}) {
  const matched_agents = new Set()

  if (phones.length) {
    const { data, error } = await supabase
      .from('agent_phones')
      .select('agent_id, phone_e164')
      .in('phone_e164', phones)
    if (!error && data) {
      for (const row of data) matched_agents.add(row.agent_id)
    }
  }

  // When nothing matches, return null + confidence 0 so we don't contaminate
  // every verdict with a weak-positive 30. The candidate-finder's matcher will
  // short-circuit on an empty matched_agent_ids array, but persistSignals will
  // also skip storing the noise row.
  if (matched_agents.size === 0) {
    return { signal_type: 'network_graph', value: null, confidence: 0 }
  }

  const value = {
    matched_agent_ids: [...matched_agents],
    queried_phones: phones.length,
    handle: handle || null,
    platform: platform || null
  }

  return {
    signal_type: 'network_graph',
    value,
    confidence: 70
  }
}

module.exports = { extract }
