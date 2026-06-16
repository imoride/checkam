'use strict'

// Extract the social media handle visible in the UI chrome of a screenshot.
//
// When a user sends a WhatsApp screenshot of an IG/TikTok/FB post instead of
// the URL, the handle is burned into the platform chrome at the very top of
// the image. OCR reliably captures it — we just need to fish it out from the
// surrounding UI labels ("Follow", verified badges, music credits, etc.).
//
// This is the key that unlocks handle-based matching for screenshot submissions.
// Without it, every screenshot creates a new __media: phantom agent even when
// the agent is already in the DB from a URL submission.

const HANDLE_RE = /[a-zA-Z0-9][a-zA-Z0-9._]{1,28}[a-zA-Z0-9]/  // 3–30 chars, no leading/trailing dots
const FOLLOW_SIGNAL = /\bfollow\b/i
const BADGE_SIGNAL = /[✓✅☑]/
const AT_RE = /@([a-zA-Z0-9._]{3,30})/

// Words that appear at the top of IG/TikTok/FB chrome but are NOT handles.
const CHROME_NOISE = new Set([
  'for', 'rent', 'sale', 'bedroom', 'bath', 'flat', 'duplex', 'bungalow',
  'home', 'house', 'property', 'agent', 'repost', 'reel', 'story', 'post',
  'share', 'like', 'comment', 'view', 'save', 'send', 'more', 'audio',
  'music', 'sound', 'asa', 'show', 'off', 'the', 'and', 'new', 'top',
  'live', 'story', 'video', 'photo', 'image', 'explore', 'search',
])

function extractHandleFromOCR(ocrText) {
  if (!ocrText) return null

  // Only scan the first 5 lines — the platform chrome is always at the top.
  const firstLines = ocrText.split('\n').slice(0, 5)

  // Pass 1: @-prefixed handle (unambiguous on any platform)
  for (const line of firstLines) {
    const m = AT_RE.exec(line)
    if (m) return { handle: m[1].toLowerCase(), platformGuess: null }
  }

  // Pass 2: IG/TikTok chrome pattern — handle followed by verified badge or "Follow"
  // e.g. "owerriagent ✓ Follow" or "owerriagent • Follow" or "owerriagent ✅"
  const topText = firstLines.join(' ')
  const segments = topText.split(/\s+/)
  for (let i = 0; i < segments.length; i++) {
    const word = segments[i]
    if (!HANDLE_RE.test(word)) continue
    if (CHROME_NOISE.has(word.toLowerCase())) continue

    // Check if the next 1–3 tokens contain a follow label or badge
    const context = segments.slice(i + 1, i + 4).join(' ')
    if (FOLLOW_SIGNAL.test(context) || BADGE_SIGNAL.test(context) || BADGE_SIGNAL.test(word)) {
      return { handle: word.toLowerCase(), platformGuess: 'instagram' }
    }
  }

  return null
}

module.exports = { extractHandleFromOCR }
