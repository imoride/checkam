'use strict'

const { appendFooter } = require('./navigation')

// All row titles ≤ 24 chars, descriptions ≤ 72, section titles ≤ 24.
// All interactive bodies ≤ 1024 chars (Cloud API hard limit).

const WELCOME_BODY =
  'Welcome to CheckAm 🏠\n\n' +
  'Your real estate fraud detector for Nigeria.\n\n' +
  'What would you like to do?\n\n' +
  '1. Verify property listing\n' +
  '2. Find verified agent near me\n' +
  '3. Report a scam\n' +
  '4. My account\n\n' +
  'Reply with a number (1-4)'

const WELCOME_LIST_SECTIONS = [
  {
    title: 'CheckAm', // ≤ 24
    rows: [
      { id: 'menu:detect',  title: '1. Verify listing',  description: 'Check if a property post is genuine' },
      { id: 'menu:find',    title: '2. Find an agent',   description: 'Verified agents near you' },
      { id: 'menu:report',  title: '3. Report a scam',   description: 'Forward voice or evidence (free)' },
      { id: 'menu:account', title: '4. My account',      description: 'Your checks and history' }
    ]
  }
]

// Interactive welcome footer is OPTIONAL (max 60 chars on interactive type).
const WELCOME_FOOTER = 'Reply with a number (1-4)'

// STEP 1 of the CHECK flow — ask for the agent's phone. The phone decides
// whether the source the user is checking IS the original poster (CASE A,
// free) or a re-poster (CASE B, paywalled). We trust the user with format and
// normalise on the backend — no hints, no clutter.
const DETECT_ASK_PHONE =
  "🔍 *Verify property listing*\n\n" +
  "What's the agent's phone number?"

// Re-prompt when the number can't be parsed. Stays minimal — no format lecture.
const DETECT_BAD_PHONE = "I couldn't read that number. Please try again."

// STEP 2 — now ask for the listing itself. ONE screenshot is enough; we read
// the handle, caption, price, phone and location straight from the image.
const DETECT_ASK_LISTING =
  '📥 Now send the listing.\n\n' +
  'Any one of these works:\n' +
  '• A Facebook, Instagram, TikTok or X link\n' +
  '• A screenshot of the post\n' +
  '• A property tour video\n' +
  "• A voice note from the agent"

// STEP 2 (button flow) — after the phone, ask WHAT they have with tappable rows.
const DETECT_INPUT_BODY = 'Good. Now, what do you have? Tap one below.'
const DETECT_INPUT_SECTIONS = [{
  title: 'What do you have?', // ≤24
  rows: [
    { id: 'detect:url', title: '📋 I have the post', description: 'A Facebook, TikTok or Instagram link' },
    { id: 'detect:pic', title: '📷 I have a picture', description: 'Screenshot or photo of the house' },
    { id: 'detect:vid', title: '🎥 I have a video', description: 'A video tour of the house' },
    { id: 'detect:voice', title: '🎤 Voice message', description: 'A voice note from the agent' }
  ]
}]

// STEP 3 (per choice) — separate plain-Nigerian-English follow-up telling the
// user EXACTLY what to do next.
const DETECT_FOLLOWUP = {
  url: 'Go and copy the URL of the post and paste it here. Maybe from Facebook, TikTok, or Instagram.',
  pic: 'Send the picture. You can send 3 or 4 pictures if you have them.\n\nWhen you have sent all of them, reply DONE.',
  vid: 'Send the video of the house.',
  voice: 'Send the voice note the agent sent you.'
}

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
  'Welcome to CheckAm 🏠\n\n' +
  'Your real estate fraud detector for Nigeria.\n\n' +
  'What would you like to do?\n\n' +
  '1. Verify property listing\n' +
  '2. Find verified agent near me\n' +
  '3. Report a scam\n' +
  '4. My account\n\n' +
  'Reply with a number (1-4)'

// Simple "My account" summary header — recent activity is appended at runtime.
const ACCOUNT_HEADER = '👤 *My account*'

module.exports = {
  WELCOME_BODY,
  WELCOME_LIST_SECTIONS,
  WELCOME_FOOTER,
  WELCOME_TEXT_FALLBACK,
  ACCOUNT_HEADER,
  DETECT_INTRO,
  DETECT_ASK_PHONE,
  DETECT_BAD_PHONE,
  DETECT_ASK_LISTING,
  DETECT_INPUT_BODY,
  DETECT_INPUT_SECTIONS,
  DETECT_FOLLOWUP,
  FIND_INTRO,
  REPORT_INTRO,
  HOW_IT_WORKS,
  SUPPORT,
  CANCEL_ACK,
  NAV_BUTTONS
}
