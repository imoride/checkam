'use strict'

const supabase = require('../../config/supabase')
const { requireAdmin } = require('../../utils/auth-middleware')

async function plugin(fastify) {
  fastify.get('/admin/scammers', { preHandler: requireAdmin('viewer') }, async (req) => {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(100, parseInt(req.query.limit) || 25)
    const offset = (page - 1) * limit

    const [{ count }, { data: rows, error }] = await Promise.all([
      supabase.from('scammer_voice_embeddings').select('*', { count: 'exact', head: true }),
      supabase.from('scammer_voice_embeddings')
        .select('id, total_reports, total_losses, first_reported_at, created_at')
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1)
    ])
    if (error) throw new Error(error.message)

    const ids = (rows || []).map((r) => r.id)
    let incidents = []
    if (ids.length) {
      const { data } = await supabase
        .from('scam_incidents')
        .select('scammer_voice_id, reported_phone, area, amount_lost')
        .in('scammer_voice_id', ids)
      incidents = data || []
    }

    const incidentMap = {}
    for (const inc of incidents) {
      if (!incidentMap[inc.scammer_voice_id]) incidentMap[inc.scammer_voice_id] = []
      incidentMap[inc.scammer_voice_id].push(inc)
    }

    return {
      rows: (rows || []).map((r) => ({
        ...r,
        incidents: incidentMap[r.id] || []
      })),
      total: count || 0,
      page,
      pages: Math.ceil((count || 0) / limit)
    }
  })
}

module.exports = plugin
