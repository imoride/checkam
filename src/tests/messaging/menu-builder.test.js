'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

require('module')._cache[require.resolve('../../config/whatsapp')] = {
  exports: { request: async () => ({}) }
}

const menus = require('../../services/messaging/menu-builder')
const { validateInteractiveBody, validateListSections, LIMITS } = require('../../services/messaging/whatsapp-send')

test('WELCOME_BODY under interactive body limit', () => {
  validateInteractiveBody(menus.WELCOME_BODY)
})

test('WELCOME_LIST_SECTIONS pass full validator', () => {
  validateListSections(menus.WELCOME_LIST_SECTIONS)
})

test('WELCOME_FOOTER under interactive footer limit', () => {
  assert.ok(menus.WELCOME_FOOTER.length <= LIMITS.INTERACTIVE_FOOTER)
})

test('All intro bodies under interactive body limit (sent via sendButtons with nav)', () => {
  for (const body of [menus.DETECT_INTRO, menus.FIND_INTRO, menus.REPORT_INTRO]) {
    validateInteractiveBody(body)
  }
})

test('HOW_IT_WORKS + SUPPORT under plain-text limit', () => {
  for (const body of [menus.HOW_IT_WORKS, menus.SUPPORT]) {
    assert.ok(body.length <= LIMITS.TEXT_BODY)
  }
})

test('NAV_BUTTONS titles within 20 chars', () => {
  for (const b of menus.NAV_BUTTONS) {
    assert.ok(b.title.length <= LIMITS.BUTTON_TITLE)
  }
})
