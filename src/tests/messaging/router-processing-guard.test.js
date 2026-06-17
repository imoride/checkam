'use strict'

// BUG 1: after a verify flow finalises, the session is marked 'processing'
// (not cleared) until the verdict is sent — so a message arriving during the
// ~30s analysis is reassured, NEVER answered with the welcome menu.

const test = require('node:test')
const assert = require('node:assert/strict')

// --- In-memory Redis stub (session.js uses get/set/del) ---
const store = new Map()
require('module')._cache[require.resolve('../../config/redis')] = {
  exports: {
    get: async (k) => (store.has(k) ? store.get(k) : null),
    set: async (k, v) => { store.set(k, v); return 'OK' },
    del: async (k) => { store.delete(k); return 1 }
  }
}

// --- Recorder for outbound WhatsApp sends ---
const sent = []
require('module')._cache[require.resolve('../../services/messaging/whatsapp-send')] = {
  exports: {
    sendText: (to, body) => { sent.push({ fn: 'sendText', body }); return Promise.resolve({}) },
    sendList: (to, body) => { sent.push({ fn: 'sendList', body }); return Promise.resolve({}) },
    markRead: () => Promise.resolve({}),
    safeSend: (fn, to, ...args) => fn(to, ...args),
    sendInteractiveOrFallback: ({ fallbackText }) => { sent.push({ fn: 'welcome', body: fallbackText }); return Promise.resolve({}) }
  }
}

// --- Stub the heavy submission processor (routing is what we test) ---
require('module')._cache[require.resolve('../../queues/submission-processor')] = {
  exports: { processSubmission: async () => ({}) }
}

const router = require('../../services/messaging/router')
const session = require('../../services/messaging/session')

const WA = '2348000000000'
const isWelcome = (s) => s.fn === 'welcome' || /Verify property listing/i.test(s.body || '')

test('BUG 1: a stray message during processing does NOT show the welcome menu', async () => {
  sent.length = 0
  store.clear()
  await session.set(WA, { flow: 'detect', step: 'processing', agent_phone: '+2349030216002' })

  await router.dispatch({ wa_id: WA, message: { type: 'text', text: { body: 'ok thanks' } } })

  assert.equal(sent.some(isWelcome), false, 'welcome menu must NOT fire during processing')
  assert.ok(sent.some((s) => /Still analysing/i.test(s.body || '')), 'should reassure instead')
})

test('control: a cold message with NO session DOES show the welcome menu', async () => {
  sent.length = 0
  store.clear()

  await router.dispatch({ wa_id: WA, message: { type: 'text', text: { body: 'zzz' } } })

  assert.ok(sent.some(isWelcome), 'cold message should show welcome (control)')
})
