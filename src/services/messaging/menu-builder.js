'use strict'

const WELCOME_BODY =
  "👋 Welcome to CheckAm\n\n" +
  "Nigeria's housing trust platform.\n" +
  'We protect you from rental scams.\n\n' +
  'What do you need?\n\n' +
  '1️⃣  🔍 CHECK a listing\n' +
  '2️⃣  🏠 FIND agents in your area\n' +
  '3️⃣  ⚠️ REPORT a scammer\n' +
  '4️⃣  ℹ️ HOW it works\n' +
  '5️⃣  📞 SUPPORT\n\n' +
  'Reply with 1, 2, 3, 4 or 5 — or tap a button.'

// WhatsApp interactive buttons max out at 3; the spec asks for 5 options,
// so we send a List for the full menu and keep button IDs aligned.
const WELCOME_LIST_SECTIONS = [
  {
    title: 'CheckAm Services',
    rows: [
      { id: 'menu:detect', title: '🔍 Check a listing', description: 'Verify if a property is genuine' },
      { id: 'menu:find', title: '🏠 Find agents', description: 'Trusted agents in your area' },
      { id: 'menu:report', title: '⚠️ Report a scammer', description: 'Forward voice/evidence — free' }
    ]
  },
  {
    title: 'More',
    rows: [
      { id: 'menu:how', title: 'ℹ️ How it works', description: 'Learn about CheckAm' },
      { id: 'menu:support', title: '📞 Support', description: 'Talk to our team' }
    ]
  }
]

const DETECT_INTRO =
  '🔍 CHECK A LISTING\n\n' +
  'Paste the link or forward me:\n' +
  '• A Facebook/Instagram/TikTok/X URL\n' +
  '• A screenshot of the listing\n' +
  '• A property tour video\n' +
  '• A WhatsApp voice note from the agent\n\n' +
  "I'll analyse it and tell you if it's been seen before, marked rented, or linked to a known scammer.\n\n" +
  '✅ Free preview. ₦1,000 to unlock confirmed contacts.'

const FIND_INTRO =
  "🏠 FIND TRUSTED AGENTS\n\n" +
  "I'll match you with agents who specialise in your area.\n\n" +
  'Please send: City, Area\n' +
  "(e.g. 'Owerri, MCC' or 'Aba, Ogbor Hill')"

const REPORT_INTRO =
  '⚠️ REPORT A SCAMMER\n\n' +
  'I am sorry this happened. Forwarding the evidence helps protect other Nigerians.\n\n' +
  'Please forward me:\n' +
  '1. Their voice note (most important — voices cannot be faked)\n' +
  '2. Their phone number\n' +
  '3. Screenshots of your conversation\n' +
  "4. A brief note: amount lost, area, what they promised\n\n" +
  'This service is FREE. Their voice fingerprint goes into our scammer registry permanently.'

const HOW_IT_WORKS =
  'ℹ️ HOW CHECKAM WORKS\n\n' +
  'We extract forensic DNA from every listing:\n' +
  '• Phone numbers (text + images + video frames)\n' +
  '• Image fingerprints (catches reposted photos)\n' +
  '• Voice fingerprints (catches scammers across names)\n' +
  '• Writing style, video style, environmental clues\n\n' +
  'When you submit a listing, we check it against everything we have seen before — and against our scammer voice registry.\n\n' +
  'No match? We save its DNA so the next victim is protected.\n\n' +
  'Reply MENU to return.'

const SUPPORT =
  "📞 SUPPORT\n\n" +
  'For help, complaints, or partnerships:\n' +
  'WhatsApp: this number\n' +
  'Email: support@checkam.ng\n\n' +
  'For urgent fraud reports involving large losses, please also contact:\n' +
  '• EFCC: 0809 326 3322\n' +
  '• Nigerian Police Force: 112\n\n' +
  'Reply MENU to return.'

module.exports = {
  WELCOME_BODY,
  WELCOME_LIST_SECTIONS,
  DETECT_INTRO,
  FIND_INTRO,
  REPORT_INTRO,
  HOW_IT_WORKS,
  SUPPORT
}
