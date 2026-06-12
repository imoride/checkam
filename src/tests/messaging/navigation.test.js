'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { appendFooter, detectKeyword, FOOTER_FULL, FOOTER_MENU_ONLY, FOOTER_PAYMENT } = require('../../services/messaging/navigation')

test('appendFooter default adds MENU + CANCEL', () => {
  const out = appendFooter('Hello')
  assert.match(out, /Reply MENU to return/)
  assert.match(out, /Reply CANCEL to stop/)
})

test('appendFooter menu_only variant omits CANCEL', () => {
  const out = appendFooter('Hello', 'menu_only')
  assert.match(out, /Reply MENU to return/)
  assert.doesNotMatch(out, /CANCEL/)
})

test('appendFooter payment variant uses "cancel"', () => {
  const out = appendFooter('Hello', 'payment')
  assert.match(out, /Reply MENU to cancel/)
})

test('appendFooter is idempotent — does not double-append', () => {
  const once = appendFooter('Hello')
  const twice = appendFooter(once)
  assert.equal(twice, once)
})

test('detectKeyword matches MENU variants', () => {
  for (const t of ['menu', 'MENU', '  Main Menu  ', 'back', 'home', 'restart']) {
    assert.equal(detectKeyword(t), 'menu', `failed: ${t}`)
  }
})

test('detectKeyword matches CANCEL variants', () => {
  for (const t of ['cancel', 'STOP', 'quit', 'Exit']) {
    assert.equal(detectKeyword(t), 'cancel', `failed: ${t}`)
  }
})

test('detectKeyword matches REVEAL variants', () => {
  for (const t of ['reveal', 'REVEAL', 'unlock', 'pay', 'full details']) {
    assert.equal(detectKeyword(t), 'reveal', `failed: ${t}`)
  }
})

test('detectKeyword returns null for non-matches', () => {
  assert.equal(detectKeyword('hi there'), null)
  assert.equal(detectKeyword(''), null)
  assert.equal(detectKeyword(null), null)
})

test('footer constants all under 60-char WhatsApp interactive limit (longest line counted)', () => {
  // For interactive footer field. We don't currently put these in the footer
  // field, but if we ever do, this guards regressions.
  for (const f of [FOOTER_FULL, FOOTER_MENU_ONLY, FOOTER_PAYMENT]) {
    const longest = Math.max(...f.split('\n').map((l) => l.length))
    assert.ok(longest <= 60, `footer line too long: ${longest}`)
  }
})
