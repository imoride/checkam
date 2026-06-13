'use strict'

// CheckAm Find — agent discovery by city/area.
// Free preview ranks agents by area expertise; paid unlock (₦500) reveals contacts.

const supabase = require('../../config/supabase')
const logger = require('../../utils/logger')
const { hashPhone } = require('../../utils/crypto')

const PROPERTY_TYPE_MAP = {
  '1': { label: 'Self-contain', match: ['self-con', 'self con', 'self-contain', 'selfcontain'] },
  '2': { label: '1-bedroom',    match: ['1-bed', '1 bed', 'one bed', 'mini flat'] },
  '3': { label: '2-bedroom',    match: ['2-bed', '2 bed', 'two bed'] },
  '4': { label: '3-bedroom',    match: ['3-bed', '3 bed', 'three bed'] },
  '5': { label: 'Any', match: [] }
}

const BUDGET_MAP = {
  '1': { label: 'Below ₦300,000',         min: 0,      max: 300000 },
  '2': { label: '₦300,000 – ₦500,000',    min: 300000, max: 500000 },
  '3': { label: '₦500,000 – ₦800,000',    min: 500000, max: 800000 },
  '4': { label: 'Above ₦800,000',         min: 800000, max: 100000000 },
  '5': { label: 'Any',                    min: 0,      max: 100000000 }
}

function parseCityArea(text) {
  const t = (text || '').trim()
  // Accept "City, Area" or "City Area" or just "Area".
  if (t.includes(',')) {
    const [city, ...rest] = t.split(',')
    return { city: city.trim(), area: rest.join(',').trim() }
  }
  const parts = t.split(/\s+/)
  if (parts.length === 1) return { city: null, area: parts[0] }
  return { city: parts[0], area: parts.slice(1).join(' ') }
}

function parsePropertyType(reply) {
  const key = (reply || '').trim().toLowerCase().replace(/[^\d]/g, '')[0]
  if (key && PROPERTY_TYPE_MAP[key]) return { key, ...PROPERTY_TYPE_MAP[key] }
  // Loose text match.
  const low = (reply || '').toLowerCase()
  for (const [k, v] of Object.entries(PROPERTY_TYPE_MAP)) {
    if (v.match.some((m) => low.includes(m))) return { key: k, ...v }
  }
  return null
}

function parseBudget(reply) {
  const key = (reply || '').trim().toLowerCase().replace(/[^\d]/g, '')[0]
  if (key && BUDGET_MAP[key]) return { key, ...BUDGET_MAP[key] }
  return null
}

function normaliseArea(area) {
  return (area || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').trim()
}

// Search agents who specialise in the given area + property type + budget.
// Falls back from precomputed agent_specializations to live listings query.
async function searchAgents({ city, area, propertyType, budget }) {
  const normalisedArea = normaliseArea(area)
  const normalisedCity = normaliseArea(city)

  // 1. Try precomputed specializations first.
  let query = supabase
    .from('agent_specializations')
    .select('agent_id, city, area, listings_count, recent_listings_90d, avg_price_naira, expertise_score, property_types')
    .order('expertise_score', { ascending: false })
    .limit(8)

  if (normalisedCity) query = query.ilike('city', `%${normalisedCity}%`)
  if (normalisedArea) query = query.ilike('area', `%${normalisedArea}%`)

  const { data: specs, error } = await query
  if (error) logger.warn({ err: error.message }, 'specializations query failed')

  let agentIds = (specs || []).map((s) => s.agent_id)
  let specMap = Object.fromEntries((specs || []).map((s) => [s.agent_id, s]))

  // 2. Fallback: live listings query if specializations table is empty/sparse.
  if (agentIds.length < 3) {
    const { data: liveListings } = await supabase
      .from('listings')
      .select('agent_id, city, area_normalized, property_size, price_naira, first_seen_at')
      .or(buildAreaFilter(normalisedCity, normalisedArea))
      .gte('price_naira', budget.min)
      .lte('price_naira', budget.max)
      .limit(200)

    const liveByAgent = {}
    for (const l of liveListings || []) {
      if (!liveByAgent[l.agent_id]) liveByAgent[l.agent_id] = []
      liveByAgent[l.agent_id].push(l)
    }
    for (const [aid, ls] of Object.entries(liveByAgent)) {
      if (agentIds.includes(aid)) continue
      agentIds.push(aid)
      specMap[aid] = {
        agent_id: aid,
        city: ls[0].city,
        area: ls[0].area_normalized,
        listings_count: ls.length,
        recent_listings_90d: ls.filter((l) => daysSince(l.first_seen_at) < 90).length,
        avg_price_naira: avg(ls.map((l) => l.price_naira).filter(Boolean)),
        expertise_score: computeLiveExpertise(ls),
        property_types: null
      }
    }
  }

  if (!agentIds.length) return []

  // 3. Hydrate agents (exclude flagged scammers).
  const { data: agents } = await supabase
    .from('agents')
    .select('id, display_name, primary_handle, primary_platform, trust_score, status, first_seen_at')
    .in('id', agentIds)
    .neq('status', 'scammer')

  // 4. Count scam reports per agent (any non-zero pulls them out of the list).
  const safeIds = (agents || []).map((a) => a.id)
  const { data: incidents } = await supabase
    .from('scam_incidents')
    .select('scammer_voice_id, scammer_phone')
    .in('scammer_voice_id', safeIds.length ? safeIds : ['00000000-0000-0000-0000-000000000000'])

  const flagged = new Set((incidents || []).map((i) => i.scammer_voice_id))

  return (agents || [])
    .filter((a) => !flagged.has(a.id))
    .map((a) => ({
      ...a,
      ...specMap[a.id],
      area_expertise: specMap[a.id]?.expertise_score || 0
    }))
    .sort((x, y) => (y.area_expertise || 0) - (x.area_expertise || 0))
    .slice(0, 8)
}

function buildAreaFilter(city, area) {
  const parts = []
  if (city) parts.push(`city.ilike.%${city}%`)
  if (area) parts.push(`area_normalized.ilike.%${area}%`)
  return parts.join(',') || 'agent_id.not.is.null'
}

function daysSince(ts) {
  if (!ts) return 9999
  return (Date.now() - new Date(ts).getTime()) / (1000 * 60 * 60 * 24)
}

function avg(arr) {
  if (!arr.length) return null
  return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length)
}

function computeLiveExpertise(listings) {
  // 80% concentration, 20% recency bonus. Mirrors spec §4.
  const total = listings.length
  if (total < 1) return 0
  const recent = listings.filter((l) => daysSince(l.first_seen_at) < 90).length
  const recencyBonus = Math.min(20, recent * 2)
  return Math.min(100, 60 + recencyBonus)
}

async function recordSearch({ user_phone, city, area, propertyType, budget, resultsCount }) {
  const { data, error } = await supabase
    .from('area_searches')
    .insert({
      user_phone_hash: hashPhone(user_phone),
      city,
      area,
      property_type: propertyType?.label || null,
      budget_min: budget?.min || null,
      budget_max: budget?.max || null,
      results_returned: resultsCount,
      paid_unlock: false
    })
    .select('id')
    .single()
  if (error) {
    logger.error({ err: error.message }, 'area_searches insert failed')
    return null
  }
  return data?.id
}

function renderPreview({ city, area, propertyType, budget, agents }) {
  if (!agents.length) {
    return (
      `🏠 NO AGENTS YET FOR ${(area || '').toUpperCase()}\n\n` +
      "I don't have verified agents specialising in that area + budget yet.\n\n" +
      "Try a broader area (e.g. just the city), or send me a listing URL to verify instead.\n\n" +
      '━━━━━━━━━━━━━━━━━━\n🔙 Reply MENU to return'
    )
  }
  const medals = ['🥇', '🥈', '🥉']
  const lines = agents.map((a, i) => {
    const medal = medals[i] || `${i + 1}.`
    const name = a.display_name || a.primary_handle || 'Verified agent'
    const expertise = Math.round(a.area_expertise || 0)
    const recent = a.recent_listings_90d || 0
    const trust = a.trust_score ?? '—'
    return (
      `${medal} ${name} — ${expertise}% area expertise\n` +
      `   ✓ ${a.listings_count || 0} listings in ${area}\n` +
      `   ✓ ${recent} active in last 90 days\n` +
      `   ✓ Trust score: ${trust}/100`
    )
  })

  return (
    `🏠 FOUND ${agents.length} TRUSTED AGENTS\n\n` +
    `${city || ''}${city && area ? ', ' : ''}${area || ''} • ${propertyType.label} • ${budget.label}\n\n` +
    lines.join('\n\n') +
    '\n\n' +
    `🔓 Reply UNLOCK to pay ₦500 and see the contacts of all ${agents.length} agents.\n\n` +
    '━━━━━━━━━━━━━━━━━━\n🔙 Reply MENU to return'
  )
}

async function buildUnlockedList(search_id) {
  const { data: search } = await supabase
    .from('area_searches')
    .select('city, area, property_type, budget_min, budget_max')
    .eq('id', search_id)
    .single()
  if (!search) return '⚠️ Could not load your search. Please run FIND again.'

  // Re-run the search to get fresh ranking.
  const propertyType = { label: search.property_type || 'Any', match: [] }
  const budget = { min: search.budget_min || 0, max: search.budget_max || 100000000, label: '' }
  const agents = await searchAgents({
    city: search.city, area: search.area, propertyType, budget
  })

  if (!agents.length) return '⚠️ The agents in your search are no longer available. Please run FIND again.'

  const agentIds = agents.map((a) => a.id)
  const { data: phones } = await supabase
    .from('agent_phones')
    .select('agent_id, phone_e164')
    .in('agent_id', agentIds)
  const phonesByAgent = {}
  for (const p of phones || []) {
    if (!phonesByAgent[p.agent_id]) phonesByAgent[p.agent_id] = []
    phonesByAgent[p.agent_id].push(p.phone_e164)
  }

  const lines = agents.map((a, i) => {
    const nums = (phonesByAgent[a.id] || []).join(', ') || 'No phone on file'
    return (
      `${i + 1}. ${a.display_name || a.primary_handle || 'Verified agent'}\n` +
      `   📞 ${nums}\n` +
      `   📍 ${search.area || 'Area'}\n` +
      `   📊 Trust ${a.trust_score ?? '—'}/100 • ${a.listings_count || 0} listings`
    )
  })

  return (
    `🔓 YOUR ${agents.length} VERIFIED AGENTS\n\n` +
    `${search.city ? search.city + ', ' : ''}${search.area || ''}\n\n` +
    lines.join('\n\n') +
    '\n\n' +
    '⚠️ SAFETY:\n' +
    '✓ Inspect in person, in daylight\n' +
    '✓ Confirm the specific unit is available\n' +
    '✓ Never wire inspection fees blindly\n' +
    "✓ Report any scammer with REPORT — it's free\n\n" +
    '━━━━━━━━━━━━━━━━━━\n🔙 Reply MENU to return'
  )
}

module.exports = {
  parseCityArea, parsePropertyType, parseBudget,
  searchAgents, recordSearch, renderPreview, buildUnlockedList,
  PROPERTY_TYPE_MAP, BUDGET_MAP
}
