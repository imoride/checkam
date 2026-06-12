'use strict'

// Display formatters used by free-preview verdicts (masked) and post-payment
// reveals (full). Never use these on stored data — only on the way OUT to
// the user.

const BUSINESS_SUFFIXES = new Set([
  'properties', 'property', 'realty', 'realtors', 'homes', 'estate', 'estates',
  'apartments', 'lodge', 'ltd', 'limited', 'nig', 'nigeria', 'concepts',
  'ventures', 'enterprise', 'enterprises', 'global', 'investments'
])

function isBusinessSuffix(word) {
  return BUSINESS_SUFFIXES.has(word.toLowerCase().replace(/[.,]/g, ''))
}

// "Chibuzo Rentals Properties" → "Chi***** R***** Properties"
function maskName(name) {
  if (!name) return 'Unnamed agent'
  const words = String(name).trim().split(/\s+/)
  return words.map((w, i) => {
    if (isBusinessSuffix(w)) return w
    const keep = i === 0 ? 3 : 1
    if (w.length <= keep) return w[0] + '*****'
    return w.slice(0, keep) + '*****'
  }).join(' ')
}

// "+2348031234567" → "0803-XXX-XX*7"
// "08031234567"    → "0803-XXX-XX*7"
function maskPhone(phone) {
  if (!phone) return '—'
  const digits = String(phone).replace(/\D/g, '')
  // Drop the 234 country code if present, restoring leading 0.
  let local = digits
  if (local.startsWith('234') && local.length >= 13) local = '0' + local.slice(3)
  if (local.length < 7) return phone
  const first4 = local.slice(0, 4)
  const last = local.slice(-1)
  return `${first4}-XXX-XX*${last}`
}

// "08031234567" → "0803-123-4567"
function formatPhone(phone) {
  if (!phone) return '—'
  const digits = String(phone).replace(/\D/g, '')
  let local = digits
  if (local.startsWith('234') && local.length >= 13) local = '0' + local.slice(3)
  if (local.length !== 11) return phone
  return `${local.slice(0, 4)}-${local.slice(4, 7)}-${local.slice(7)}`
}

// "facebook" → "Facebook", "tiktok" → "TikTok"
const PLATFORM_LABELS = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  twitter: 'X',
  jiji: 'Jiji',
  propertypro: 'PropertyPro',
  whatsapp: 'WhatsApp',
  other: 'Other'
}

// platforms = array of platform strings actually detected for this agent.
// Renders: "✅ Facebook   ✅ TikTok"
function platformsLine(platforms = []) {
  const uniq = [...new Set(platforms.filter(Boolean).map((p) => String(p).toLowerCase()))]
  if (!uniq.length) return '—'
  return uniq.map((p) => `✅ ${PLATFORM_LABELS[p] || p}`).join('   ')
}

const NAIRA = (kobo) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`
const NAIRA_DIRECT = (n) => `₦${Math.round(n).toLocaleString('en-NG')}`

function relativeDate(iso, nowDate = new Date()) {
  if (!iso) return 'unknown date'
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return 'unknown date'
  const days = Math.floor((nowDate - then) / (24 * 60 * 60 * 1000))
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  if (days < 365) {
    const months = Math.floor(days / 30)
    return `${months} month${months === 1 ? '' : 's'} ago`
  }
  const years = Math.floor(days / 365)
  return `${years} year${years === 1 ? '' : 's'} ago`
}

module.exports = {
  maskName,
  maskPhone,
  formatPhone,
  platformsLine,
  PLATFORM_LABELS,
  NAIRA,
  NAIRA_DIRECT,
  relativeDate,
  isBusinessSuffix
}
