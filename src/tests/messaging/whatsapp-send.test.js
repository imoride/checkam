'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

// Stub the network layer — we only care about pre-send validation.
require('module')._cache[require.resolve('../../config/whatsapp')] = {
  exports: { request: async () => ({}) }
}

const {
  validateText,
  validateInteractiveBody,
  validateButtons,
  validateListSections,
  LIMITS,
  WhatsAppValidationError
} = require('../../services/messaging/whatsapp-send')

test('validateText accepts under 4096 chars', () => {
  validateText('x'.repeat(4096))
})

test('validateText rejects over 4096', () => {
  assert.throws(() => validateText('x'.repeat(4097)), WhatsAppValidationError)
})

test('validateInteractiveBody rejects over 1024', () => {
  validateInteractiveBody('x'.repeat(1024))
  assert.throws(() => validateInteractiveBody('x'.repeat(1025)), WhatsAppValidationError)
})

test('validateButtons enforces ≤3 buttons + 20-char title', () => {
  validateButtons([{ id: 'a', title: 'OK' }, { id: 'b', title: 'Cancel' }])
  assert.throws(
    () => validateButtons([{ id: 'a', title: 'x'.repeat(21) }]),
    WhatsAppValidationError
  )
  assert.throws(
    () => validateButtons([{ id: '1', title: 'A' }, { id: '2', title: 'B' }, { id: '3', title: 'C' }, { id: '4', title: 'D' }]),
    WhatsAppValidationError
  )
})

test('validateListSections enforces row title 24 + description 72', () => {
  validateListSections([
    {
      title: 'Section',
      rows: [{ id: 'a', title: 'Pick me', description: 'short' }]
    }
  ])
  assert.throws(() => validateListSections([
    { title: 'Section', rows: [{ id: 'a', title: 'x'.repeat(25), description: 'ok' }] }
  ]), WhatsAppValidationError)
  assert.throws(() => validateListSections([
    { title: 'Section', rows: [{ id: 'a', title: 'ok', description: 'x'.repeat(73) }] }
  ]), WhatsAppValidationError)
})

test('LIMITS matches WhatsApp Cloud API documented values', () => {
  assert.equal(LIMITS.TEXT_BODY, 4096)
  assert.equal(LIMITS.INTERACTIVE_BODY, 1024)
  assert.equal(LIMITS.BUTTON_TITLE, 20)
  assert.equal(LIMITS.LIST_ROW_TITLE, 24)
  assert.equal(LIMITS.LIST_ROW_DESCRIPTION, 72)
  assert.equal(LIMITS.MAX_BUTTONS, 3)
})
