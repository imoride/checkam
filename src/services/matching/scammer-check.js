'use strict'

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')

const SCAMMER_THRESHOLD = 0.85

// Cosine similarity match against scammer_voice_embeddings.
// Returns { is_scammer, confidence, total_reports, total_losses, first_reported } or null.
async function checkVoice(embedding) {
  if (!embedding || !Array.isArray(embedding) || embedding.length === 0) return null

  const vec = `[${embedding.join(',')}]`
  const { data, error } = await supabase.rpc('match_scammer_voice', {
    query_embedding: vec,
    similarity_threshold: SCAMMER_THRESHOLD,
    match_count: 1
  })

  // If RPC isn't present, fall back to a direct query (handles fresh installs).
  if (error?.message?.includes('match_scammer_voice')) {
    const { data: rows, error: qerr } = await supabase
      .from('scammer_voice_embeddings')
      .select('id, embedding, total_reports, total_losses_naira, first_reported')
      .limit(50)
    if (qerr || !rows?.length) return null
    let best = null
    for (const row of rows) {
      const e = parseVec(row.embedding)
      if (!e) continue
      const sim = cosine(embedding, e)
      if (!best || sim > best.similarity) best = { ...row, similarity: sim }
    }
    if (!best || best.similarity < SCAMMER_THRESHOLD) return null
    return {
      is_scammer: true,
      confidence: best.similarity,
      total_reports: best.total_reports,
      total_losses: best.total_losses_naira,
      first_reported: best.first_reported
    }
  }

  if (error) {
    logger.error({ err: error.message }, 'scammer voice check failed')
    return null
  }
  const top = data?.[0]
  if (!top || top.similarity < SCAMMER_THRESHOLD) return null
  return {
    is_scammer: true,
    confidence: top.similarity,
    total_reports: top.total_reports,
    total_losses: top.total_losses_naira,
    first_reported: top.first_reported
  }
}

function parseVec(v) {
  if (Array.isArray(v)) return v
  if (typeof v === 'string') {
    try { return JSON.parse(v) } catch { /* may be pgvector "[1,2,3]" form */ }
    const m = v.replace(/^\[/, '').replace(/\]$/, '').split(',').map(Number)
    return m.some(Number.isNaN) ? null : m
  }
  return null
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0
  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

module.exports = { checkVoice, cosine, SCAMMER_THRESHOLD }
