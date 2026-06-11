'use strict'

const { request } = require('../../config/whatsapp')
const logger = require('../../utils/logger')

async function sendText(to, body, opts = {}) {
  return request('/messages', {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { preview_url: opts.preview_url ?? false, body }
  })
}

async function sendButtons(to, body, buttons) {
  return request('/messages', {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: body },
      action: {
        buttons: buttons.map((b) => ({
          type: 'reply',
          reply: { id: b.id, title: b.title.slice(0, 20) }
        }))
      }
    }
  })
}

async function sendList(to, body, sections, buttonLabel = 'Choose') {
  return request('/messages', {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: body },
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

async function safeSend(fn, to, ...args) {
  try {
    return await fn(to, ...args)
  } catch (err) {
    logger.error({ err: err.message, to }, 'whatsapp send failed')
    return null
  }
}

module.exports = { sendText, sendButtons, sendList, markRead, safeSend }
