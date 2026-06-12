'use strict'

// Universal navigation. Every non-receipt outbound message ends with one of
// these footers, and the router intercepts MENU/CANCEL/REVEAL keywords BEFORE
// any flow handler sees them.

const DIVIDER = '━━━━━━━━━━━━━━━━━━'

const FOOTER_FULL = `${DIVIDER}\n🔙 Reply MENU to return\n❌ Reply CANCEL to stop`
const FOOTER_MENU_ONLY = `${DIVIDER}\n🔙 Reply MENU to return`
const FOOTER_PAYMENT = `${DIVIDER}\n🔙 Reply MENU to cancel`

function appendFooter(message, variant = 'full') {
  if (!message) return message
  if (message.includes(DIVIDER)) return message // already has a footer
  const footer =
    variant === 'menu_only' ? FOOTER_MENU_ONLY :
    variant === 'payment'   ? FOOTER_PAYMENT :
                              FOOTER_FULL
  return `${message.trimEnd()}\n${footer}`
}

// Returns 'menu' | 'cancel' | 'reveal' | 'report' | null
function detectKeyword(text) {
  if (!text || typeof text !== 'string') return null
  const t = text.trim().toLowerCase()
  if (['menu', 'main menu', 'back', 'home', 'start over', 'restart'].includes(t)) return 'menu'
  if (['cancel', 'stop', 'quit', 'exit', 'end'].includes(t)) return 'cancel'
  if (['reveal', 'unlock', 'pay', 'show full', 'full details'].includes(t)) return 'reveal'
  if (['report', 'report scam', 'it was a scam'].includes(t)) return 'report'
  return null
}

module.exports = {
  DIVIDER,
  FOOTER_FULL,
  FOOTER_MENU_ONLY,
  FOOTER_PAYMENT,
  appendFooter,
  detectKeyword
}
