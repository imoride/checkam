'use strict'

const logger = require('../../utils/logger')
const session = require('./session')
const wa = require('./whatsapp-send')
const menus = require('./menu-builder')
const nav = require('./navigation')
const supabase = require('../../config/supabase')
const env = require('../../config/env')
const find = require('../find/find-search')
const { initializeFindUnlock } = require('../payment/paystack-init')
const { parseUserPhone, hashPhone } = require('../../utils/crypto')
const mediaBuffer = require('./media-buffer')

// How long to keep grouping media that arrives across separate messages (the
// combo case: a video + screenshot forwarded together). Replying DONE finalises
// immediately. In-process timers (single Render instance) keyed by wa_id.
const COLLECT_DEBOUNCE_MS = 30000
const collectTimers = new Map()

const FLOWS = {
  DETECT: 'detect',
  FIND: 'find',
  REPORT: 'report'
}

const URL_REGEX = /https?:\/\/\S+/i

async function sendWelcome(to) {
  return wa.sendInteractiveOrFallback({
    to,
    interactive: () => wa.sendList(
      to,
      menus.WELCOME_BODY,
      menus.WELCOME_LIST_SECTIONS,
      'Menu',
      { footer: menus.WELCOME_FOOTER }
    ),
    fallbackText: menus.WELCOME_TEXT_FALLBACK
  })
}

async function sendIntro(to, body) {
  return wa.safeSend(wa.sendText, to, body)
}

async function startDetect(to) {
  await session.patch(to, { flow: FLOWS.DETECT, step: 'awaiting_phone', agent_phone: null })
  await sendIntro(to, menus.DETECT_ASK_PHONE)
}

async function startFind(to) {
  await session.patch(to, { flow: FLOWS.FIND, step: 'awaiting_area' })
  await sendIntro(to, menus.FIND_INTRO)
}

async function startReport(to) {
  await session.patch(to, { flow: FLOWS.REPORT, step: 'awaiting_evidence' })
  await sendIntro(to, menus.REPORT_INTRO)
}

function matchMenuShortcut(text) {
  const t = (text || '').trim().toLowerCase()
  if (['1', '1️⃣', 'check', 'detect', 'verify'].includes(t)) return 'detect'
  if (['2', '2️⃣', 'find', 'agents'].includes(t)) return 'find'
  if (['3', '3️⃣', 'report', 'scam'].includes(t)) return 'report'
  if (['4', '4️⃣', 'account', 'my account'].includes(t)) return 'account'
  if (['how', 'info'].includes(t)) return 'how'
  if (['support', 'help'].includes(t)) return 'support'
  if (['hi', 'hello', 'hey', 'start', 'good morning', 'good afternoon', 'good evening'].includes(t)) return 'menu'
  return null
}

async function handleInteractiveReply(to, reply) {
  const id = reply?.id || ''
  switch (id) {
    case 'menu:detect':  return startDetect(to)
    case 'menu:find':    return startFind(to)
    case 'menu:report':  return startReport(to)
    case 'menu:account': return handleAccount(to)
    case 'menu:how':     return wa.safeSend(wa.sendText, to, menus.HOW_IT_WORKS)
    case 'menu:support': return wa.safeSend(wa.sendText, to, menus.SUPPORT)
    case 'nav:menu':     return handleMenuKeyword(to)
    case 'nav:cancel':   return handleCancelKeyword(to)
    default:
      if (id.startsWith('detect:')) return handleInputTypeChoice(to, id.split(':')[1])
      if (id.startsWith('fu:')) return handleFollowUpReply(to, id)
      logger.warn({ id }, 'unknown interactive reply id')
      return sendWelcome(to)
  }
}

async function handleMenuKeyword(to) {
  await session.clear(to)
  return sendWelcome(to)
}

async function handleCancelKeyword(to) {
  await session.clear(to)
  return wa.safeSend(wa.sendText, to, menus.CANCEL_ACK)
}

// REVEAL keyword: look up the user's most recent paywall-eligible submission
// (CONFIRMED_MATCH or MULTI_CANDIDATE, not yet paid) and send a Paystack link.
async function handleRevealKeyword(to) {
  const { hashPhone } = require('../../utils/crypto')
  const { initializeUnlock } = require('../payment/paystack-init')

  const { data: rows, error } = await supabase
    .from('submissions')
    .select('id, verdict_type')
    .eq('user_phone_hash', hashPhone(to))
    .in('verdict_type', ['CONFIRMED_MATCH', 'MULTI_CANDIDATE', 'SUSPICIOUS_REPOST', 'STOLEN_LISTING'])
    .eq('paid_unlock', false)
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) logger.error({ err: error.message }, 'reveal lookup failed')

  const submission = rows?.[0]
  if (!submission) {
    return wa.safeSend(
      wa.sendText,
      to,
      'I have nothing pending to reveal right now.\nSend me a listing first, then reply REVEAL after the analysis.\n\n' +
        '🔙 Reply MENU to return'
    )
  }

  try {
    const multiVerdicts = new Set(['MULTI_CANDIDATE', 'SUSPICIOUS_REPOST', 'STOLEN_LISTING'])
    const kind = multiVerdicts.has(submission.verdict_type) ? 'multi' : 'detect'
    const amount = kind === 'multi' ? env.MULTI_CANDIDATE_UNLOCK_PRICE_KOBO : env.UNLOCK_PRICE_KOBO
    const { payment_url } = await initializeUnlock({
      submission_id: submission.id,
      user_phone: to,
      amount_kobo: amount,
      kind
    })
    const naira = `₦${Math.round(amount / 100).toLocaleString('en-NG')}`
    const body =
      '💳 PAYMENT\n\n' +
      `To reveal the full details for this listing, pay ${naira} via this secure link:\n\n` +
      `${payment_url}\n\n` +
      "After payment, I'll send the revealed details immediately.\n\n" +
      '⚠️ Only use the link above. CheckAm never asks for payment in any other way.\n\n' +
      '━━━━━━━━━━━━━━━━━━\n🔙 Reply MENU to cancel'
    await wa.safeSend(wa.sendText, to, body, { preview_url: true })
  } catch (err) {
    logger.error({ err: err.message }, 'paystack init failed')
    await wa.safeSend(
      wa.sendText,
      to,
      '⚠️ Could not generate the payment link. Please try again in a minute, or reply SUPPORT.'
    )
  }
}

async function handleFollowUpReply(to, id) {
  // id format: "fu:<submission_id>:<choice>"
  const parts = id.split(':')
  const submission_id = parts[1]
  const choice = parts[2]
  const map = {
    got_house: { reported_status: 'available', ack: '🎉 Glad it worked out. Thanks for letting me know!' },
    considering: { reported_status: 'available', ack: '👍 Good luck with the decision.' },
    already_rented: { reported_status: 'rented_reported', ack: '🙏 Logged. Future users will be warned this unit is already rented.' },
    was_scam: { reported_status: 'scam', ack: '🛡️ Logged as scam. Forward me their voice note next so I can blacklist them.' }
  }
  const action = map[choice]
  if (!action) return
  await supabase.from('listing_status_reports').insert({
    submission_id,
    reported_status: action.reported_status,
    inspection_date: new Date().toISOString().slice(0, 10)
  })
  await supabase.from('submissions').update({ follow_up_response: choice }).eq('id', submission_id)
  await wa.safeSend(wa.sendText, to, action.ack)
}

async function dispatch({ wa_id, message }) {
  logger.info({
    wa_id, type: message.type,
    text_preview: message.text?.body ? message.text.body.slice(0, 60) : null,
    interactive_id: message.interactive?.button_reply?.id || message.interactive?.list_reply?.id || null
  }, 'router dispatch')

  // Last-inbound timestamp for /diagnose visibility.
  session.markInbound(wa_id).catch(() => {})

  // 1. ALWAYS check MENU / CANCEL / REVEAL keywords BEFORE any flow logic.
  if (message.type === 'text') {
    const kw = nav.detectKeyword(message.text?.body)
    if (kw === 'menu')   return handleMenuKeyword(wa_id)
    if (kw === 'cancel') return handleCancelKeyword(wa_id)
    if (kw === 'reveal') return handleRevealKeyword(wa_id)
    if (kw === 'report') return startReport(wa_id)
    const body = message.text?.body?.trim().toLowerCase() || ''
    if (body === 'unlock' || body === 'pay') return handleFindUnlock(wa_id)
    if (body === 'agents') return handleFindAgentsKeyword(wa_id)
  }

  const state = await session.get(wa_id)

  // 2. Interactive replies (buttons / lists).
  if (message.type === 'interactive') {
    const reply =
      message.interactive?.button_reply ||
      message.interactive?.list_reply
    return handleInteractiveReply(wa_id, reply)
  }

  // 3. Text routing.
  if (message.type === 'text') {
    const body = message.text?.body || ''
    const shortcut = matchMenuShortcut(body)
    if (shortcut === 'menu')    return sendWelcome(wa_id)
    if (shortcut === 'detect')  return startDetect(wa_id)
    if (shortcut === 'find')    return startFind(wa_id)
    if (shortcut === 'report')  return startReport(wa_id)
    if (shortcut === 'account') return handleAccount(wa_id)
    if (shortcut === 'how')     return wa.safeSend(wa.sendText, wa_id, menus.HOW_IT_WORKS)
    if (shortcut === 'support') return wa.safeSend(wa.sendText, wa_id, menus.SUPPORT)

    // 4. URL pasted while NOT already in the CHECK flow. Honour phone-first:
    //    stash the URL, start CHECK at the phone step, and ask for the agent's
    //    number. The user can reply SKIP to fall straight through to analysis.
    if (URL_REGEX.test(body) && (!state || state.flow !== FLOWS.DETECT)) {
      await session.patch(wa_id, {
        flow: FLOWS.DETECT, step: 'awaiting_phone', agent_phone: null, pending_url: body.match(URL_REGEX)[0]
      })
      return sendIntro(wa_id, menus.DETECT_ASK_PHONE)
    }

    // No recognized command and no active flow → show welcome.
    if (!state) return sendWelcome(wa_id)
  }

  // 5. Stray media with no active flow → ask which flow.
  if (['image', 'video', 'audio', 'document'].includes(message.type) && !state?.flow) {
    return wa.safeSend(
      wa.sendText,
      wa_id,
      'Got your media. What do you want to do with it?\n\n' +
        '1️⃣ CHECK this listing\n' +
        '3️⃣ REPORT a scammer\n\n' +
        'Reply 1 or 3.\n\n' +
        '━━━━━━━━━━━━━━━━━━\n🔙 Reply MENU to return\n❌ Reply CANCEL to stop'
    )
  }

  // 6. Active flow handoff.
  if (state?.flow === FLOWS.DETECT) return handleDetectStep({ wa_id, message, state })
  if (state?.flow === FLOWS.FIND)   return handleFindStep({ wa_id, message, state })
  if (state?.flow === FLOWS.REPORT) return enqueueReportSubmission({ wa_id, message })

  return sendWelcome(wa_id)
}

// Step machine for the CHECK flow: phone → "what do you have?" buttons →
// collect media (buffered across messages) → analyse as ONE case.
async function handleDetectStep({ wa_id, message, state }) {
  // ---- STEP 1: awaiting the agent's phone number ----
  if (state.step === 'awaiting_phone') {
    if (message.type === 'text') {
      const body = (message.text?.body || '').trim()

      if (/^skip$/i.test(body)) {
        if (state.pending_url) return beginCollect(wa_id, { ...state, agent_phone: null }, 'url', urlMessage(state.pending_url))
        await session.patch(wa_id, { agent_phone: null, step: 'awaiting_input_type' })
        return sendInputTypeList(wa_id)
      }

      // A pasted URL instead of a phone → skip phone, collect it.
      if (URL_REGEX.test(body)) {
        return beginCollect(wa_id, { ...state, agent_phone: null }, 'url', message)
      }

      const phone = parseUserPhone(body)
      if (!phone) return wa.safeSend(wa.sendText, wa_id, menus.DETECT_BAD_PHONE)
      if (state.pending_url) return beginCollect(wa_id, { ...state, agent_phone: phone }, 'url', urlMessage(state.pending_url))
      await session.patch(wa_id, { agent_phone: phone, step: 'awaiting_input_type' })
      return sendInputTypeList(wa_id)
    }

    // Media instead of a phone → skip phone, start collecting it.
    return beginCollect(wa_id, { ...state, agent_phone: null }, null, message)
  }

  // ---- STEP 2: tapped a button (handled in handleInputTypeChoice) OR sent
  //      media directly without tapping → just start collecting it. ----
  if (state.step === 'awaiting_input_type') {
    return beginCollect(wa_id, state, null, message)
  }

  // ---- STEP 3: collecting media until DONE / debounce ----
  if (state.step === 'collecting') {
    return collectMessage({ wa_id, message, state })
  }

  // ---- STEP 4: analysis in flight — never pop the menu, just reassure. ----
  if (state.step === 'processing') {
    return wa.safeSend(wa.sendText, wa_id, '⏳ Still analysing your last listing — one moment.')
  }

  return startDetect(wa_id)
}

// Show the tappable "what do you have?" list after the phone is captured.
async function sendInputTypeList(wa_id) {
  return wa.sendInteractiveOrFallback({
    to: wa_id,
    interactive: () => wa.sendList(wa_id, menus.DETECT_INPUT_BODY, menus.DETECT_INPUT_SECTIONS, 'Choose'),
    fallbackText: 'What do you have? Reply with:\n• a link\n• a picture\n• a video\n• a voice note'
  })
}

// User tapped one of the four rows → send the plain-English follow-up and start
// collecting. (Item 2: a SEPARATE message tells them exactly what to do next.)
async function handleInputTypeChoice(wa_id, kind) {
  const expect = ['url', 'pic', 'vid', 'voice'].includes(kind) ? kind : null
  await session.patch(wa_id, { step: 'collecting', expect, buffer: mediaBuffer.emptyBuffer() })
  return wa.safeSend(wa.sendText, wa_id, menus.DETECT_FOLLOWUP[expect] || menus.DETECT_FOLLOWUP.url)
}

// Transition into collecting with the first message already in hand.
async function beginCollect(wa_id, state, expect, firstMessage) {
  const buffer = mediaBuffer.emptyBuffer()
  const next = { ...state, step: 'collecting', expect, buffer }
  await session.patch(wa_id, { step: 'collecting', expect, buffer, agent_phone: next.agent_phone })
  return collectMessage({ wa_id, message: firstMessage, state: next })
}

// Fold one message into the buffer; finalise on DONE or after the debounce.
async function collectMessage({ wa_id, message, state }) {
  const body = message.type === 'text' ? (message.text?.body || '').trim() : ''
  if (/^done$/i.test(body)) return finalizeCollection(wa_id)

  if (['document', 'sticker', 'location', 'contacts'].includes(message.type)) {
    return wa.safeSend(wa.sendText, wa_id, 'Please send a link, a picture, a video, or a voice note.')
  }

  const buffer = mediaBuffer.appendMessage(state.buffer || mediaBuffer.emptyBuffer(), message)
  await session.patch(wa_id, { buffer })

  if (!mediaBuffer.hasMedia(buffer)) {
    return wa.safeSend(wa.sendText, wa_id, 'Send a link, a picture, a video, or a voice note — or reply DONE.')
  }

  scheduleCollectFinalize(wa_id)

  const n = buffer.images.length
  const ack = (state.expect === 'pic' || n > 1)
    ? `📎 Got ${n} picture${n === 1 ? '' : 's'}. Send more if you have, or reply *DONE* to start.`
    : '📎 Got it. Add a screenshot if you have one, or reply *DONE* to start.'
  return wa.safeSend(wa.sendText, wa_id, ack)
}

// (Re)start the 30s grouping window. A new attachment resets it; DONE skips it.
function scheduleCollectFinalize(wa_id) {
  const existing = collectTimers.get(wa_id)
  if (existing) clearTimeout(existing)
  collectTimers.set(wa_id, setTimeout(() => {
    finalizeCollection(wa_id).catch((err) => logger.error({ err: err.message }, 'collect finalize (timer) failed'))
  }, COLLECT_DEBOUNCE_MS))
}

// Merge the buffered media into ONE case and run the pipeline.
async function finalizeCollection(wa_id) {
  const t = collectTimers.get(wa_id)
  if (t) { clearTimeout(t); collectTimers.delete(wa_id) }

  const state = await session.get(wa_id)
  const buffer = state?.buffer
  if (!buffer || !mediaBuffer.hasMedia(buffer)) {
    return wa.safeSend(wa.sendText, wa_id, 'I did not get any listing to check. Reply *1* to start again.')
  }

  const content = mediaBuffer.mergeToContent(buffer)
  await wa.safeSend(wa.sendText, wa_id, '🔬 Analysing... give me 30 seconds.')

  // BUG 1 FIX: do NOT clear the session here. Mark it 'processing' and keep the
  // flow so a message arriving during the ~30s analysis (or a late DONE) is
  // handled gracefully instead of hitting dispatch's `if (!state) sendWelcome`
  // and popping the welcome menu BEFORE the verdict. The session is cleared
  // only once analysis settles (see processSubmissionInline).
  await session.patch(wa_id, { step: 'processing', buffer: null })

  processSubmissionInline({
    user_phone: wa_id,
    message_type: 'combo',
    message_id: null,
    url: content.url || null,
    agent_phone: state.agent_phone || null,
    content
  })
}

// Synthesise a text message object carrying a stashed URL.
function urlMessage(url) {
  return { type: 'text', text: { body: url } }
}

function processSubmissionInline(payload) {
  const { processSubmission } = require('../../queues/submission-processor')
  processSubmission({ data: payload })
    .catch((err) => {
      logger.error({ err: err.message, user_phone: payload.user_phone }, 'inline submission processing failed')
      return wa.safeSend(wa.sendText, payload.user_phone,
        '⚠️ Analysis failed. Please try again in a minute.\n\n🔙 Reply MENU to return').catch(() => {})
    })
    // Clear the conversational state only AFTER the verdict (or error) is sent,
    // so the 'processing' guard covers the whole analysis window (BUG 1 fix).
    .finally(() => session.clear(payload.user_phone).catch(() => {}))
}

async function enqueueReportSubmission({ wa_id, message }) {
  await wa.safeSend(
    wa.sendText,
    wa_id,
    '⚠️ Recording your report. Thank you for protecting others. I may follow up with a few questions.\n\n' +
      '━━━━━━━━━━━━━━━━━━\n🔙 Reply MENU to return'
  )
  const content = await extractContent(message)
  const payload = {
    user_phone: wa_id,
    audio_url: content.audioUrl,
    audio_duration: content.audioDuration,
    description: content.text,
    screenshot_urls: (content.images || []).map((i) => i.url).filter(Boolean)
  }
  try {
    const queues = require('../../queues')
    await queues.enqueueReport(payload)
  } catch (err) {
    logger.warn({ err: err.message }, 'BullMQ report enqueue failed — processing inline')
    const { processReport } = require('../../queues/report-processor')
    processReport({ data: payload }).catch((e) =>
      logger.error({ err: e.message }, 'inline report processing failed'))
  }
}

async function handleFindStep({ wa_id, message, state }) {
  if (message.type !== 'text') {
    return wa.safeSend(wa.sendText, wa_id,
      'Please reply with text. Send the area, or 1-5 for the menu options.\n\n🔙 Reply MENU to return')
  }
  const body = message.text?.body || ''

  if (state.step === 'awaiting_area') {
    const { city, area } = find.parseCityArea(body)
    if (!area) {
      return wa.safeSend(wa.sendText, wa_id,
        "I couldn't read that area. Send like: 'Owerri, MCC' or 'Aba, Ogbor Hill'.\n\n🔙 Reply MENU to return")
    }
    await session.patch(wa_id, { city, area, step: 'awaiting_property_type' })
    return wa.safeSend(wa.sendText, wa_id,
      `Got it — searching trusted agents in ${[city, area].filter(Boolean).join(', ')}.\n\n` +
      'What kind of property?\n' +
      '1️⃣ Self-contain\n2️⃣ 1-bedroom\n3️⃣ 2-bedroom\n4️⃣ 3-bedroom\n5️⃣ Anything\n\n' +
      '━━━━━━━━━━━━━━━━━━\n🔙 Reply MENU to return\n❌ Reply CANCEL to stop')
  }

  if (state.step === 'awaiting_property_type') {
    const propertyType = find.parsePropertyType(body)
    if (!propertyType) {
      return wa.safeSend(wa.sendText, wa_id,
        "I didn't get that. Reply with 1, 2, 3, 4, or 5.\n\n🔙 Reply MENU to return")
    }
    await session.patch(wa_id, { propertyType, step: 'awaiting_budget' })
    return wa.safeSend(wa.sendText, wa_id,
      `Budget range?\n` +
      '1️⃣ Below ₦300,000\n2️⃣ ₦300,000 – ₦500,000\n3️⃣ ₦500,000 – ₦800,000\n' +
      '4️⃣ Above ₦800,000\n5️⃣ Open to any\n\n' +
      '━━━━━━━━━━━━━━━━━━\n🔙 Reply MENU to return\n❌ Reply CANCEL to stop')
  }

  if (state.step === 'awaiting_budget') {
    const budget = find.parseBudget(body)
    if (!budget) {
      return wa.safeSend(wa.sendText, wa_id,
        "I didn't get that. Reply with 1, 2, 3, 4, or 5.\n\n🔙 Reply MENU to return")
    }
    await session.patch(wa_id, { budget, step: 'awaiting_unlock' })
    await wa.safeSend(wa.sendText, wa_id, '🔎 Searching the agent registry...')
    return runFindSearch({ wa_id, state: { ...state, budget } })
  }

  // Fallback — already showed preview, prompt user.
  return wa.safeSend(wa.sendText, wa_id,
    'Reply UNLOCK to pay ₦500 and reveal the agents, or MENU to return.')
}

async function runFindSearch({ wa_id, state }) {
  try {
    const { city, area, propertyType, budget } = state
    const agents = await find.searchAgents({ city, area, propertyType, budget })
    const search_id = await find.recordSearch({
      user_phone: wa_id, city, area, propertyType, budget,
      resultsCount: agents.length
    })
    await session.patch(wa_id, { search_id })
    const preview = find.renderPreview({ city, area, propertyType, budget, agents })
    await wa.safeSend(wa.sendText, wa_id, preview)
  } catch (err) {
    logger.error({ err: err.message }, 'find search failed')
    await wa.safeSend(wa.sendText, wa_id,
      '⚠️ Search failed. Please try again in a minute.\n\n🔙 Reply MENU to return')
  }
}

async function handleFindUnlock(wa_id) {
  const state = await session.get(wa_id)
  if (!state?.search_id) {
    return wa.safeSend(wa.sendText, wa_id,
      'You have no pending area search. Send FIND first to discover agents, then UNLOCK to reveal contacts.\n\n🔙 Reply MENU to return')
  }
  try {
    const { payment_url } = await initializeFindUnlock({
      search_id: state.search_id, user_phone: wa_id
    })
    const naira = `₦${Math.round(env.FIND_AREA_UNLOCK_PRICE_KOBO / 100).toLocaleString('en-NG')}`
    const body =
      '💳 PAYMENT — AREA UNLOCK\n\n' +
      `To reveal all agent contacts in your search, pay ${naira} via this secure link:\n\n` +
      `${payment_url}\n\n` +
      "After payment I'll send the full agent list immediately.\n\n" +
      '⚠️ Only use the link above. CheckAm never asks for payment in any other way.\n\n' +
      '━━━━━━━━━━━━━━━━━━\n🔙 Reply MENU to cancel'
    await wa.safeSend(wa.sendText, wa_id, body, { preview_url: true })
  } catch (err) {
    logger.error({ err: err.message }, 'find paystack init failed')
    await wa.safeSend(wa.sendText, wa_id,
      '⚠️ Could not generate the payment link. Please try again in a minute, or reply SUPPORT.')
  }
}

// AGENTS keyword: after paid unlock, fetch the latest unlocked area search.
async function handleFindAgentsKeyword(wa_id) {
  const { hashPhone } = require('../../utils/crypto')
  const { data: rows, error } = await supabase
    .from('area_searches')
    .select('id')
    .eq('user_phone_hash', hashPhone(wa_id))
    .eq('paid_unlock', true)
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) logger.error({ err: error.message }, 'find AGENTS lookup failed')

  const search = rows?.[0]
  if (!search) {
    return wa.safeSend(wa.sendText, wa_id,
      'I have no unlocked area searches for you yet. Send FIND first, choose your area, then pay to unlock.\n\n🔙 Reply MENU to return')
  }
  const list = await find.buildUnlockedList(search.id)
  return wa.safeSend(wa.sendText, wa_id, list)
}

// "My account" (menu option 4) — a clean summary of the user's recent checks.
async function handleAccount(wa_id) {
  let body = menus.ACCOUNT_HEADER + '\n\n'
  try {
    const { data: rows } = await supabase
      .from('submissions')
      .select('verdict_type, created_at, paid_unlock')
      .eq('user_phone_hash', hashPhone(wa_id))
      .order('created_at', { ascending: false })
      .limit(5)

    const labels = {
      VERIFIED: '✅ Verified',
      MISMATCH: '⚠️ Number did not match',
      STOLEN_LISTING: '⚠️ Possible stolen listing',
      UNVERIFIED: '🆕 Could not verify',
      KNOWN_SCAMMER: '🚨 Known scammer'
    }

    if (!rows?.length) {
      body += "You haven't checked any listings yet.\n\nSend *1* to verify your first property."
    } else {
      const total = rows.length
      body += `Recent checks (${total}):\n\n`
      for (const r of rows) {
        const label = labels[r.verdict_type] || '🔍 Checked'
        const paid = r.paid_unlock ? ' • unlocked' : ''
        body += `${label} — ${new Date(r.created_at).toLocaleDateString('en-NG')}${paid}\n`
      }
      body += '\nSend *1* to verify another listing.'
    }
  } catch (err) {
    logger.error({ err: err.message }, 'account view failed')
    body += 'Could not load your history right now. Please try again shortly.'
  }
  return wa.safeSend(wa.sendText, wa_id, body)
}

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

module.exports = { dispatch, sendWelcome }
