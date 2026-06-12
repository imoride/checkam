'use strict'

const { Queue } = require('bullmq')
const connection = require('../../config/redis')
const supabase = require('../../config/supabase')
const { requireAdmin } = require('../../utils/auth-middleware')

async function plugin(fastify) {
  fastify.get('/admin/health', { preHandler: requireAdmin('viewer') }, async () => {
    const checks = {}
    // Supabase round-trip
    try {
      const t = Date.now()
      await supabase.from('agents').select('id', { head: true, count: 'exact' }).limit(1)
      checks.supabase = { ok: true, latency_ms: Date.now() - t }
    } catch (err) { checks.supabase = { ok: false, error: err.message } }

    // Redis ping
    try {
      const t = Date.now()
      await connection.ping()
      checks.redis = { ok: true, latency_ms: Date.now() - t }
    } catch (err) { checks.redis = { ok: false, error: err.message } }

    // Queue depth
    try {
      const queues = ['submissions', 'reports', 'follow-ups']
      checks.queues = {}
      for (const name of queues) {
        const q = new Queue(name, { connection })
        checks.queues[name] = {
          waiting: await q.getWaitingCount(),
          active: await q.getActiveCount(),
          failed: await q.getFailedCount(),
          delayed: await q.getDelayedCount()
        }
        await q.close()
      }
    } catch (err) { checks.queues = { ok: false, error: err.message } }

    return { status: 'ok', timestamp: new Date().toISOString(), checks }
  })

  fastify.get('/admin/audit', { preHandler: requireAdmin('admin') }, async (req) => {
    const limit = Math.min(200, Number(req.query.limit) || 50)
    const { data } = await supabase
      .from('audit_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit)
    return { rows: data || [] }
  })
}

module.exports = plugin
