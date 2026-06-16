'use strict'

const { appendFooter } = require('./navigation')

// All row titles ≤ 24 chars, descriptions ≤ 72, section titles ≤ 24.
// All interactive bodies ≤ 1024 chars (Cloud API hard limit).

const WELCOME_BODY =
  "👋 Welcome to CheckAm\n\n" +
  "Nigeria's housing trust platform.\n" +
  'We protect you from rental scams.\n\n' +
  'What do you need?\n\n' +
  '1️⃣ 🔍 CHECK a listing\n' +
  '2️⃣ 🏠 FIND agents in your area\n' +
  '3️⃣ ⚠️ REPORT a scammer\n' +
  '4️⃣ ℹ️ HOW it works\n' +
  '5️⃣ 📞 SUPPORT\n\n' +
  'Reply with 1, 2, 3, 4 or 5 — or tap a button.'

const WELCOME_LIST_SECTIONS = [
  {
    title: 'CheckAm Services', // 16
    rows: [
      { id: 'menu:detect', title: '🔍 Check a listing',      description: 'Verify if a property is genuine' },
      { id: 'menu:find',   title: '🏠 Find agents',          description: 'Trusted agents in your area' },
      { id: 'menu:report', title: '⚠️ Report a scammer',     description: 'Forward voice or evidence (free)' }
    ]
  },
  {
    title: 'More',
    rows: [
      { id: 'menu:how',     title: 'ℹ️ How it works', description: 'Learn about CheckAm' },
      { id: 'menu:support', title: '📞 Support',      description: 'Talk to our team' }
    ]
  }
]

// Interactive welcome footer is OPTIONAL (max 60 chars on interactive type).
const WELCOME_FOOTER = 'Or reply CANCEL anytime to stop'

// STEP 1 of the CHECK flow — ask for the agent's phone first. The phone is the
// single strongest signal for deciding whether the source the user is looking
// at IS the original poster (CASE A, free) or a re-poster (CASE B, paywalled).
const DETECT_ASK_PHONE = appendFooter(
  '🔍 CHECK A LISTING\n\n' +
  "What phone number is the agent using?\n" +
  'Send it like: 0803 123 4567\n\n' +
  "Reply SKIP if you don't have it yet — I can still analyse the listing."
)

// STEP 2 — now ask for the listing itself.
const DETECT_ASK_LISTING = appendFooter(
  '📥 Now send the listing.\n\n' +
  'You can send ANY of these:\n' +
  '• A Facebook / Instagram / TikTok / X link\n' +
  '• ONE screenshot showing the agent + caption + photos\n' +
  '• A property tour video\n' +
  "• A voice note from the agent"
)

// STEP 3 — only shown when the user sent a screenshot. Ask for the caption so
// price / phone / location text is recoverable even if OCR misses it.
const DETECT_ASK_CAPTION = appendFooter(
  '📸 Got your screenshot.\n\n' +
  "To analyse it better, also paste the agent's caption / description as text.\n\n" +
  "Reply DONE if there's no caption to add."
)

// Kept for backward-compat (any code still importing DETECT_INTRO).
const DETECT_INTRO = DETECT_ASK_PHONE

const FIND_INTRO = appendFooter(
  '🏠 FIND TRUSTED AGENTS\n\n' +
  "I'll match you with agents who specialise in your area.\n\n" +
  'Please send: City, Area\n' +
  "(e.g. 'Owerri, MCC' or 'Aba, Ogbor Hill')"
)

const REPORT_INTRO = appendFooter(
  '⚠️ REPORT A SCAMMER\n\n' +
  'I am sorry this happened. Forwarding the evidence helps protect other Nigerians.\n\n' +
  'Please forward me:\n' +
  '1. Their voice note (voices cannot be faked)\n' +
  '2. Their phone number\n' +
  '3. Screenshots of your conversation\n' +
  '4. Brief note: amount lost, area, what they promised\n\n' +
  'This service is FREE.'
)

const HOW_IT_WORKS = appendFooter(
  'ℹ️ HOW CHECKAM WORKS\n\n' +
  'We extract forensic DNA from every listing:\n' +
  '• Phone numbers (text + images + video frames)\n' +
  '• Image fingerprints (catches reposted photos)\n' +
  '• Voice fingerprints (catches scammers across names)\n' +
  '• Writing style, video style, environmental clues\n\n' +
  'When you submit a listing, we check it against everything we have seen before — and against our scammer voice registry.\n\n' +
  'No match? We save its DNA so the next victim is protected.',
  'menu_only'
)

const SUPPORT = appendFooter(
  '📞 SUPPORT\n\n' +
  'For help, complaints, or partnerships:\n' +
  'WhatsApp: this number\n' +
  'Email: support@checkam.ng\n\n' +
  'For urgent fraud reports involving large losses, please also contact:\n' +
  '• EFCC: 0809 326 3322\n' +
  '• Nigerian Police Force: 112',
  'menu_only'
)

const CANCEL_ACK = 'Got it. Reply HI anytime to start over.'

// Quick-reply buttons used on every flow prompt where the user is expected to
// send media or text next. Titles ≤ 20 chars.
const NAV_BUTTONS = [
  { id: 'nav:menu',   title: '🔙 Menu' },
  { id: 'nav:cancel', title: '❌ Cancel' }
]

// Plain-text version used when interactive lists/buttons fail. Also used as
// the canonical welcome message so the user always sees the full menu inline,
// even if the interactive list's clickable button isn't visible on their device.
const WELCOME_TEXT_FALLBACK =
  '👋 Welcome to CheckAm\n\n' +
  "Nigeria's housing trust platform.\n" +
  'We protect you from rental scams.\n\n' +
  'What do you need?\n\n' +
  '1️⃣ 🔍 CHECK a listing\n' +
  '2️⃣ 🏠 FIND agents in your area\n' +
  '3️⃣ ⚠️ REPORT a scammer\n' +
  '4️⃣ ℹ️ HOW it works\n' +
  '5️⃣ 📞 SUPPORT\n\n' +
  'Reply with 1, 2, 3, 4 or 5.\n\n' +
  '━━━━━━━━━━━━━━━━━━\n' +
  '🔙 Reply MENU anytime to return\n' +
  '❌ Reply CANCEL anytime to stop'

module.exports = {
  WELCOME_BODY,
  WELCOME_LIST_SECTIONS,
  WELCOME_FOOTER,
  WELCOME_TEXT_FALLBACK,
  DETECT_INTRO,
  DETECT_ASK_PHONE,
  DETECT_ASK_LISTING,
  DETECT_ASK_CAPTION,
  FIND_INTRO,
  REPORT_INTRO,
  HOW_IT_WORKS,
  SUPPORT,
  CANCEL_ACK,
  NAV_BUTTONS
}
