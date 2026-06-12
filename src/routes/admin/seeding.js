'use strict'

// csv-parse is lazy-required inside the bulk-seed handler so a missing module
// in production can never crash boot — it would only fail that one route.
const supabase = require('../../config/supabase')
const { requireAdmin } = require('../../utils/auth-middleware')
const { normalizeNigerianPhone } = require('../../utils/crypto')

const singleSchema = {
  body: {
    type: 'object',
    required: ['display_name'],
    properties: {
      display_name: { type: 'string', maxLength: 200 },
      primary_handle: { type: 'string', maxLength: 200 },
      primary_platform: { type: 'string', maxLength: 50 },
      city: { type: 'string', maxLength: 100 },
      area: { type: 'string', maxLength: 100 },
      phones: { type: 'array', items: { type: 'string' }, maxItems: 10 },
      notes: { type: 'string', maxLength: 1000 }
    },
    additionalProperties: false
  }
}

async function plugin(fastify) {
  fastify.post('/admin/seed/single', { preHandler: requireAdmin('admin'), schema: singleSchema }, async (req, reply) => {
    const { display_name, primary_handle, primary_platform, city, area, phones = [], notes } = req.body

    const { data: agent, error } = await supabase.from('agents').insert({
      display_name, primary_handle, primary_platform, notes
    }).select('id').single()
    if (error) return reply.code(400).send({ error: error.message })

    if (phones.length) {
      const rows = phones.map((p) => ({
        agent_id: agent.id,
        phone_e164: normalizeNigerianPhone(p),
        source: 'manual_seed'
      }))
      await supabase.from('agent_phones').insert(rows)
    }
    if (city || area) {
      await supabase.from('agent_specializations').insert({
        agent_id: agent.id,
        city: city || 'unknown',
        area: area || 'unknown',
        listings_count: 0,
        recent_listings_90d: 0,
        expertise_score: 0
      })
    }
    await supabase.from('audit_log').insert({
      action: 'AGENT_SEEDED',
      actor_id: req.admin.sub,
      target: agent.id,
      metadata: { display_name, phones }
    })
    return { agent_id: agent.id }
  })

  fastify.post('/admin/seed/bulk', { preHandler: requireAdmin('admin') }, async (req, reply) => {
    const csv = typeof req.body?.csv === 'string' ? req.body.csv : null
    if (!csv) return reply.code(400).send({ error: 'csv_required' })

    let parse
    try { ({ parse } = require('csv-parse/sync')) }
    catch (err) { return reply.code(500).send({ error: 'csv_module_missing', detail: err.message }) }

    let rows
    try { rows = parse(csv, { columns: true, skip_empty_lines: true, trim: true }) }
    catch (err) { return reply.code(400).send({ error: 'csv_parse_failed', detail: err.message }) }

    let inserted = 0
    const errors = []
    for (const r of rows) {
      if (!r.display_name) { errors.push({ row: r, reason: 'missing_display_name' }); continue }
      const { data, error } = await supabase.from('agents').insert({
        display_name: r.display_name,
        primary_handle: r.primary_handle || null,
        primary_platform: r.primary_platform || null,
        notes: r.notes || null
      }).select('id').single()
      if (error) { errors.push({ row: r, reason: error.message }); continue }

      const phones = String(r.phones || '').split(/[,;]/).map((s) => s.trim()).filter(Boolean)
      if (phones.length) {
        await supabase.from('agent_phones').insert(phones.map((p) => ({
          agent_id: data.id,
          phone_e164: normalizeNigerianPhone(p),
          source: 'bulk_seed'
        })))
      }
      inserted++
    }

    await supabase.from('audit_log').insert({
      action: 'BULK_SEED',
      actor_id: req.admin.sub,
      metadata: { attempted: rows.length, inserted, errored: errors.length }
    })
    return { inserted, errored: errors.length, errors }
  })
}

module.exports = plugin
