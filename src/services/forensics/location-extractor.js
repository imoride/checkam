'use strict'

// Lightweight location extractor for Nigerian rental listings. Pulls a human
// location string out of the caption / OCR text so the verdict can show a
// "Location:" line. Returns null when nothing recognisable is present — we
// never invent a location to fill the template.

// Common SE-Nigeria cities/towns plus the big national hubs. Kept deliberately
// small and high-precision; expand as real listings surface new areas.
const KNOWN_PLACES = [
  // Imo / Owerri belt (CheckAm's first market)
  'owerri', 'orji', 'egbu', 'hispacon', 'ikenegbu', 'aladinma', 'works layout',
  'world bank', 'new owerri', 'naze', 'nekede', 'ihiagwa', 'avu', 'obinze',
  'mbaise', 'okigwe', 'orlu', 'mbaitoli', 'douglas road', 'wetheral',
  // wider South-East / South-South
  'aba', 'umuahia', 'enugu', 'onitsha', 'awka', 'nnewi', 'port harcourt', 'ph',
  'uyo', 'calabar', 'asaba', 'warri',
  // national hubs
  'lagos', 'abuja', 'ikeja', 'lekki', 'ajah', 'yaba', 'surulere', 'gwarinpa',
  'wuse', 'maitama', 'kubwa'
]

// "off/along/behind/near Egbu Express Road", "off Wetheral Road", etc.
// Deliberately conservative: requires a true ROAD/STREET-type suffix, and does
// NOT accept the loose "by ... Estate" / "... Gate" forms that matched agency
// names like "By Legit Jinny Real Estate".
const ROAD_PHRASE = new RegExp(
  '\\b(?:off|along|behind|beside|opposite|near)\\s+' +
  "([A-Z][A-Za-z0-9'.]+(?:\\s+[A-Z][A-Za-z0-9'.]+){0,4}\\s+" +
  '(?:road|rd|street|st|avenue|ave|junction|express|expressway|crescent|close))\\b',
  'i'
)

function extractLocation(text) {
  if (!text) return null
  const clean = String(text).replace(/\s+/g, ' ').trim()

  // 1. A descriptive "off X Road" style phrase is the most useful.
  const road = clean.match(ROAD_PHRASE)
  if (road) return titleCase(road[0])

  // 2. Otherwise the most specific known place name mentioned.
  const lower = clean.toLowerCase()
  let best = null
  for (const place of KNOWN_PLACES) {
    const idx = lower.indexOf(place)
    if (idx === -1) continue
    // word-ish boundary check so "ph" doesn't match inside "phone"
    const before = idx === 0 ? ' ' : lower[idx - 1]
    const after = lower[idx + place.length] ?? ' '
    if (/[a-z0-9]/.test(before) || /[a-z0-9]/.test(after)) continue
    if (!best || place.length > best.length) best = place
  }
  return best ? titleCase(best) : null
}

function titleCase(s) {
  return s.replace(/\b([a-z])/gi, (m) => m.toUpperCase())
}

module.exports = { extractLocation, KNOWN_PLACES }
