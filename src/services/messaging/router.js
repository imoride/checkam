'use strict'

const logger = require('../../utils/logger')
const session = require('./session')
const wa = require('./whatsapp-send')
const menus = require('./menu-builder')

// FLOW IDs — persisted in session so multi-step Find/Report flows resume cleanly.
const FLOWS = {
  DETECT: 'detect',
  FIND: 'find',
  REPORT: 'report'
}

const URL_REGEX = /https?:\/\/\S+/i
const PHONE_REGEX = /(\+?234|0)[789][01]\d{8}/

async function sendWelcome(to) {
  await wa.safeSend(wa.sendList, to, menus.WELCOME_BODY, menus.WELCOME_LIST_SECTIONS, 'Menu')
}

async function startDetect(to) {
  await session.patch(to, { flow: FLOWS.DETECT, step: 'awaiting_content' })
  await wa.safeSend(wa.sendText, to, menus.DETECT_INTRO)
}

async function startFind(to) {
  await session.patch(to, { flow: FLOWS.FIND, step: 'awaiting_area' })
  await wa.safeSend(wa.sendText, to, menus.FIND_INTRO)
}

async function startReport(to) {
  await session.patch(to, { flow: FLOWS.REPORT, step: 'awaiting_evidence' })
  await wa.safeSend(wa.sendText, to, menus.REPORT_INTRO)
}

function matchMenuShortcut(text) {
  const t = (text || '').trim().toLowerCase()
  if (['1', '1️⃣', 'check', 'detect'].includes(t)) return 'detect'
  if (['2', '2️⃣', 'find', 'agents'].includes(t)) return 'find'
  if (['3', '3️⃣', 'report', 'scam'].includes(t)) return 'report'
  if (['4', '4️⃣', 'how', 'info'].includes(t)) return 'how'
  if (['5', '5️⃣', 'support', 'help'].includes(t)) return 'support'
  if (['menu', 'start', 'hi', 'hello', 'hey'].includes(t)) return 'menu'
  return null
}

async function handleInteractiveReply(to, reply) {
  const id = reply?.id || ''
  switch (id) {
    case 'menu:detect': return startDetect(to)
    case 'menu:find':   return startFind(to)
    case 'menu:report': return startReport(to)
    case 'menu:how':    return wa.safeSend(wa.sendText, to, menus.HOW_IT_WORKS)
    case 'menu:support':return wa.safeSend(wa.sendText, to, menus.SUPPORT)
    default:
      logger.warn({ id }, 'unknown interactive reply id')
      return sendWelcome(to)
  }
}

// Top-level dispatch. Called from the webhook queue worker.
// `message` is the parsed WhatsApp message object.
async function dispatch({ wa_id, message }) {
  const state = await session.get(wa_id)

  // Interactive replies (buttons / lists)
  if (message.type === 'interactive') {
    const reply =
      message.interactive?.button_reply ||
      message.interactive?.list_reply
    return handleInteractiveReply(wa_id, reply)
  }

  // First contact OR explicit "menu" keyword => show welcome
  if (message.type === 'text') {
    const shortcut = matchMenuShortcut(message.text?.body)
    if (shortcut === 'menu' || (!state && !shortcut)) {
      return sendWelcome(wa_id)
    }
    if (shortcut === 'detect') return startDetect(wa_id)
    if (shortcut === 'find')   return startFind(wa_id)
    if (shortcut === 'report') return startReport(wa_id)
    if (shortcut === 'how')    return wa.safeSend(wa.sendText, wa_id, menus.HOW_IT_WORKS)
    if (shortcut === 'support')return wa.safeSend(wa.sendText, wa_id, menus.SUPPORT)
  }

  // Heuristic: a stray URL with no flow active => treat as Detect
  if (message.type === 'text' && URL_REGEX.test(message.text?.body || '')) {
    if (!state || state.flow !== FLOWS.DETECT) await startDetect(wa_id)
    return enqueueDetectSubmission({ wa_id, message })
  }

  // Stray media => prompt user to pick a flow
  if (['image', 'video', 'audio', 'document'].includes(message.type) && !state?.flow) {
    return wa.safeSend(
      wa.sendText,
      wa_id,
      'Got your media. What do you want to do with it?\n\n' +
        '1️⃣ CHECK this listing\n' +
        '2️⃣ REPORT a scammer\n\n' +
        'Reply 1 or 3.'
    )
  }

  // Active flow => hand off
  if (state?.flow === FLOWS.DETECT) return enqueueDetectSubmission({ wa_id, message })
  if (state?.flow === FLOWS.FIND)   return handleFindStep({ wa_id, message, state })
  if (state?.flow === FLOWS.REPORT) return enqueueReportSubmission({ wa_id, message })

  return sendWelcome(wa_id)
}

// --- Flow handoffs (Phase 2 will wire these to the BullMQ submission processor) ---

async function enqueueDetectSubmission({ wa_id, message }) {
  await wa.safeSend(wa.sendText, wa_id, '🔍 Analyzing... give me 30 seconds.')
  const queues = require('../../queues')
  const content = await extractContent(message)
  await queues.enqueueSubmission({
    user_phone: wa_id,
    message_type: message.type,
    message_id: message.id,
    url: content.url || null,
    content
  })
}

async function enqueueReportSubmission({ wa_id, message }) {
  await wa.safeSend(
    wa.sendText,
    wa_id,
    '⚠️ Recording your report. Thank you for protecting others. I may follow up with a few questions.'
  )
  const queues = require('../../queues')
  const content = await extractContent(message)
  await queues.enqueueReport({
    user_phone: wa_id,
    audio_url: content.audioUrl,
    audio_duration: content.audioDuration,
    description: content.text,
    screenshot_urls: (content.images || []).map((i) => i.url).filter(Boolean)
  })
}

// Phase 2 stub: hydrates a message into the normalized content shape the
// pipeline expects. Real WhatsApp media download is added by Phase 3 media
// pipeline (yt-dlp + ffmpeg). For now we forward IDs so the worker can lazy-fetch.
async function extractContent(message) {
  const out = {}
  if (message.type === 'text') {
    out.text = message.text?.body || ''
    const urlMatch = out.text.match(URL_REGEX)
    if (urlMatch) out.url = urlMatch[0]
  }
  if (message.type === 'image') out.images = [{ wa_media_id: message.image?.id }]
  if (message.type === 'video') out.video = { wa_media_id: message.video?.id }
  if (message.type === 'audio') out.audioWaId = message.audio?.id
  return out
}

async function handleFindStep({ wa_id, message, state }) {
  // Phase 1: capture the area + send placeholder. Phase 2 implements property-type / budget prompts.
  if (state.step === 'awaiting_area' && message.type === 'text') {
    await session.patch(wa_id, { area: message.text.body, step: 'awaiting_property_type' })
    await wa.safeSend(
      wa.sendText,
      wa_id,
      `Got it — searching for trusted agents in ${message.text.body}.\n\n` +
        'What kind of property?\n' +
        '1️⃣ Self-contain\n2️⃣ 1-bedroom\n3️⃣ 2-bedroom\n4️⃣ 3-bedroom\n5️⃣ Anything'
    )
    return
  }
  // TODO Phase 2: property type → budget → query agent_specializations.
  await wa.safeSend(wa.sendText, wa_id, '🛠️ Find flow wiring up — full agent search ships in Phase 2.')
}

module.exports = { dispatch, sendWelcome }
