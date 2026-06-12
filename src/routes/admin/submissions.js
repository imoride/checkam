'use strict'

const supabase = require('../../config/supabase')
const { requireAdmin } = require('../../utils/auth-middleware')

async function plugin(fastify) {
  fastify.get('/admin/submissions', { preHandler: requireAdmin('viewer') }, async (req) => {
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(100, Number(req.query.limit) || 25)
    const verdict = req.query.verdict
    const platform = req.query.platform

    let q = supabase
      .from('submissions')
      .select('id, user_phone_hash, message_type, source_url, source_platform, verdict_type, match_confidence, paid_unlock, created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1)

    if (verdict) q = q.eq('verdict_type', verdict)
    if (platform) q = q.eq('source_platform', platform)

    const { data, count, error } = await q
    if (error) throw new Error(error.message)
    return { rows: data || [], total: count || 0, page, limit }
  })

  fastify.get('/admin/submissions/:id', { preHandler: requireAdmin('viewer') }, async (req, reply) => {
    const { id } = req.params
    const [sub, signals, fingerprints, voices, styles, videos] = await Promise.all([
      supabase.from('submissions').select('*').eq('id', id).maybeSingle(),
      supabase.from('forensic_signals').select('*').eq('submission_id', id),
      supabase.from('image_fingerprints').select('*').eq('submission_id', id),
      supabase.from('voice_embeddings').select('id, duration_seconds, snr, agent_id').eq('submission_id', id),
      supabase.from('writing_styles').select('*').eq('submission_id', id),
      supabase.from('videographer_styles').select('*').eq('submission_id', id)
    ])
    if (!sub.data) return reply.code(404).send({ error: 'not_found' })
    return {
      submission: sub.data,
      forensic_signals: signals.data || [],
      image_fingerprints: fingerprints.data || [],
      voice_embeddings: voices.data || [],
      writing_styles: styles.data || [],
      videographer_styles: videos.data || []
    }
  })
}

module.exports = plugin
