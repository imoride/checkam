'use strict'

const { request } = require('../../config/whatsapp')
const logger = require('../../utils/logger')
const eventLog = require('../../utils/event-log')

// WhatsApp Cloud API hard limits (v21.0). Source: developers.facebook.com.
// Hit any of these and the API returns #131009 OAuthException 400.
const LIMITS = {
  TEXT_BODY: 4096,
  INTERACTIVE_BODY: 1024,
  INTERACTIVE_HEADER: 60,
  INTERACTIVE_FOOTER: 60,
  BUTTON_TITLE: 20,
  BUTTON_ID: 256,
  LIST_BUTTON: 20,
  LIST_SECTION_TITLE: 24,
  LIST_ROW_TITLE: 24,
  LIST_ROW_DESCRIPTION: 72,
  LIST_ROW_ID: 200,
  MAX_BUTTONS: 3,
  MAX_LIST_ROWS_PER_SECTION: 10,
  MAX_LIST_SECTIONS: 10
}

class WhatsAppValidationError extends Error {
  constructor(message, field, length) {
    super(`whatsapp payload invalid (${field}=${length} chars): ${message}`)
    this.field = field
    this.length = length
  }
}

function assertMax(label, value, max) {
  if (value == null) return
  const len = String(value).length
  if (len > max) {
    throw new WhatsAppValidationError(`exceeds ${max}`, label, len)
  }
}

function validateText(body) {
  assertMax('text.body', body, LIMITS.TEXT_BODY)
}

function validateInteractiveBody(body) {
  assertMax('interactive.body', body, LIMITS.INTERACTIVE_BODY)
}

function validateButtons(buttons) {
  if (!Array.isArray(buttons) || buttons.length === 0) {
    throw new WhatsAppValidationError('buttons array empty', 'buttons', 0)
  }
  if (buttons.length > LIMITS.MAX_BUTTONS) {
    throw new WhatsAppValidationError(`max ${LIMITS.MAX_BUTTONS} buttons`, 'buttons', buttons.length)
  }
  for (const b of buttons) {
    assertMax('button.title', b.title, LIMITS.BUTTON_TITLE)
    assertMax('button.id', b.id, LIMITS.BUTTON_ID)
  }
}

function validateListSections(sections) {
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new WhatsAppValidationError('list sections empty', 'sections', 0)
  }
  if (sections.length > LIMITS.MAX_LIST_SECTIONS) {
    throw new WhatsAppValidationError(`max ${LIMITS.MAX_LIST_SECTIONS} sections`, 'sections', sections.length)
  }
  for (const s of sections) {
    assertMax('section.title', s.title, LIMITS.LIST_SECTION_TITLE)
    if (!Array.isArray(s.rows) || s.rows.length === 0) {
      throw new WhatsAppValidationError('section has no rows', 'rows', 0)
    }
    if (s.rows.length > LIMITS.MAX_LIST_ROWS_PER_SECTION) {
      throw new WhatsAppValidationError(`max ${LIMITS.MAX_LIST_ROWS_PER_SECTION} rows/section`, 'rows', s.rows.length)
    }
    for (const r of s.rows) {
      assertMax('row.title', r.title, LIMITS.LIST_ROW_TITLE)
      assertMax('row.description', r.description, LIMITS.LIST_ROW_DESCRIPTION)
      assertMax('row.id', r.id, LIMITS.LIST_ROW_ID)
    }
  }
}

async function sendText(to, body, opts = {}) {
  validateText(body)
  return request('/messages', {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { preview_url: opts.preview_url ?? false, body }
  })
}

async function sendButtons(to, body, buttons, opts = {}) {
  validateInteractiveBody(body)
  validateButtons(buttons)
  if (opts.footer) assertMax('footer.text', opts.footer, LIMITS.INTERACTIVE_FOOTER)
  return request('/messages', {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: body },
      ...(opts.footer ? { footer: { text: opts.footer } } : {}),
      action: {
        buttons: buttons.map((b) => ({
          type: 'reply',
          reply: { id: String(b.id).slice(0, LIMITS.BUTTON_ID), title: String(b.title).slice(0, LIMITS.BUTTON_TITLE) }
        }))
      }
    }
  })
}

async function sendList(to, body, sections, buttonLabel = 'Choose', opts = {}) {
  validateInteractiveBody(body)
  assertMax('action.button', buttonLabel, LIMITS.LIST_BUTTON)
  validateListSections(sections)
  if (opts.footer) assertMax('footer.text', opts.footer, LIMITS.INTERACTIVE_FOOTER)
  return request('/messages', {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: body },
      ...(opts.footer ? { footer: { text: opts.footer } } : {}),
      action: { button: buttonLabel, sections }
    }
  })
}

async function markRead(message_id) {
  return request('/messages', {
    messaging_product: 'whatsapp',
    status: 'read',
    message_id
  })
}

// Wraps any send call so a transient network or validation error doesn't bring
// down a queue worker mid-job. Returns null on failure so the caller can
// decide whether to fall back to a simpler message.
async function safeSend(fn, to, ...args) {
  try {
    return await fn(to, ...args)
  } catch (err) {
    if (err instanceof WhatsAppValidationError) {
      logger.error({ err: err.message, field: err.field, length: err.length, to }, 'whatsapp validation failed — payload not sent')
      eventLog.pushError(err, { type: 'wa_validation', field: err.field, length: err.length, to_last4: String(to).slice(-4) })
    } else {
      logger.error({ err: err.message, to, fn: fn.name }, 'whatsapp send failed')
      eventLog.pushError(err, { type: 'wa_send', fn: fn.name, to_last4: String(to).slice(-4) })
    }
    return null
  }
}

// Send something — anything — to the user. Tries the interactive flavour first;
// if that fails (WhatsApp rejects payload, token wrong, validator throws), falls
// back to a plain-text version so the user always gets a reply.
async function sendInteractiveOrFallback({ to, interactive, fallbackText }) {
  const res = await safeSend(interactive)
  if (res !== null) return res
  logger.warn({ to }, 'interactive send failed — falling back to plain text')
  return safeSend(sendText, to, fallbackText)
}

module.exports = {
  sendText,
  sendButtons,
  sendList,
  markRead,
  safeSend,
  sendInteractiveOrFallback,
  validateText,
  validateInteractiveBody,
  validateButtons,
  validateListSections,
  LIMITS,
  WhatsAppValidationError
}
