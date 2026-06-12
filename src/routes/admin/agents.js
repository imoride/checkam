'use strict'

const supabase = require('../../config/supabase')
const { requireAdmin } = require('../../utils/auth-middleware')

async function plugin(fastify) {
  fastify.get('/admin/agents', { preHandler: requireAdmin('viewer') }, async (req) => {
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(100, Number(req.query.limit) || 25)
    const status = req.query.status
    const search = (req.query.q || '').trim()

    let q = supabase
      .from('agents')
      .select('id, display_name, primary_handle, primary_platform, status, trust_score, first_seen_at', { count: 'exact' })
      .order('first_seen_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1)

    if (status) q = q.eq('status', status)
    if (search) q = q.or(`display_name.ilike.%${search}%,primary_handle.ilike.%${search}%`)

    const { data, count, error } = await q
    if (error) throw new Error(error.message)
    return { rows: data || [], total: count || 0, page, limit }
  })

  fastify.get('/admin/agents/:id', { preHandler: requireAdmin('viewer') }, async (req, reply) => {
    const { id } = req.params
    const [agent, phones, listings, recentSubs] = await Promise.all([
      supabase.from('agents').select('*').eq('id', id).maybeSingle(),
      supabase.from('agent_phones').select('*').eq('agent_id', id),
      supabase.from('listings').select('*').eq('agent_id', id).order('first_seen_at', { ascending: false }),
      supabase.from('submissions').select('id, verdict_type, match_confidence, created_at').eq('matched_agent_id', id).order('created_at', { ascending: false }).limit(10)
    ])
    if (!agent.data) return reply.code(404).send({ error: 'not_found' })
    return {
      agent: agent.data,
      phones: phones.data || [],
      listings: listings.data || [],
      recent_submissions: recentSubs.data || []
    }
  })

  fastify.patch('/admin/agents/:id', { preHandler: requireAdmin('admin') }, async (req, reply) => {
    const { id } = req.params
    const patch = {}
    if (typeof req.body?.trust_score === 'number') patch.trust_score = Math.max(0, Math.min(100, req.body.trust_score))
    if (typeof req.body?.status === 'string') patch.status = req.body.status
    if (typeof req.body?.notes === 'string') patch.notes = req.body.notes
    if (!Object.keys(patch).length) return reply.code(400).send({ error: 'no_fields' })

    const { data, error } = await supabase.from('agents').update(patch).eq('id', id).select().single()
    if (error) return reply.code(400).send({ error: error.message })

    await supabase.from('audit_log').insert({
      action: 'AGENT_UPDATED',
      actor_id: req.admin.sub,
      target: id,
      metadata: patch
    })
    return { agent: data }
  })
}

module.exports = plugin
