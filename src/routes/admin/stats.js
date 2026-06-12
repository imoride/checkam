'use strict'

const supabase = require('../../config/supabase')
const { requireAdmin } = require('../../utils/auth-middleware')

async function plugin(fastify) {
  fastify.get('/admin/stats/overview', { preHandler: requireAdmin('viewer') }, async () => {
    const [agents, submissions, paid, scammers, listings, reports] = await Promise.all([
      supabase.from('agents').select('*', { count: 'exact', head: true }),
      supabase.from('submissions').select('*', { count: 'exact', head: true }),
      supabase.from('submissions').select('*', { count: 'exact', head: true }).eq('paid_unlock', true),
      supabase.from('scammer_voice_embeddings').select('*', { count: 'exact', head: true }),
      supabase.from('listings').select('*', { count: 'exact', head: true }),
      supabase.from('scam_reports').select('*', { count: 'exact', head: true }).eq('status', 'pending')
    ])

    const { data: byVerdict } = await supabase
      .from('submissions')
      .select('verdict_type')
      .limit(5000)
    const verdictBreakdown = (byVerdict || []).reduce((acc, r) => {
      acc[r.verdict_type || 'UNKNOWN'] = (acc[r.verdict_type || 'UNKNOWN'] || 0) + 1
      return acc
    }, {})

    const { data: revenueRows } = await supabase
      .from('audit_log')
      .select('metadata, created_at')
      .eq('action', 'REVEAL_DELIVERED')
      .gte('created_at', new Date(Date.now() - 30 * 86400 * 1000).toISOString())
    const revenue_kobo_30d = (revenueRows || []).reduce((sum, r) => sum + (r.metadata?.amount_kobo || 0), 0)

    return {
      counters: {
        agents: agents.count || 0,
        submissions: submissions.count || 0,
        paid_unlocks: paid.count || 0,
        scammers: scammers.count || 0,
        listings: listings.count || 0,
        pending_reports: reports.count || 0
      },
      verdict_breakdown: verdictBreakdown,
      revenue_kobo_30d
    }
  })

  fastify.get('/admin/stats/daily', { preHandler: requireAdmin('viewer') }, async () => {
    const { data, error } = await supabase
      .from('daily_stats')
      .select('*')
      .order('day', { ascending: false })
      .limit(30)
    if (error) throw new Error(error.message)
    return { days: data || [] }
  })

  fastify.get('/admin/stats/by-platform', { preHandler: requireAdmin('viewer') }, async () => {
    const { data } = await supabase.from('submissions').select('source_platform').limit(5000)
    const breakdown = (data || []).reduce((acc, r) => {
      const k = r.source_platform || 'unknown'
      acc[k] = (acc[k] || 0) + 1
      return acc
    }, {})
    return { breakdown }
  })
}

module.exports = plugin
