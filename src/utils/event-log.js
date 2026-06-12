'use strict'

// In-memory ring buffer of recent webhook events and errors.
// Visible via GET /diagnose so we can debug "bot doesn't reply" without
// log access. Process-local — restarts on every deploy.

const MAX = 50
const events = []
const errors = []

function pushEvent(evt) {
  events.unshift({ at: new Date().toISOString(), ...evt })
  if (events.length > MAX) events.length = MAX
}

function pushError(err, context = {}) {
  errors.unshift({
    at: new Date().toISOString(),
    message: err?.message || String(err),
    stack: err?.stack?.split('\n').slice(0, 4).join('\n'),
    ...context
  })
  if (errors.length > MAX) errors.length = MAX
}

function snapshot() {
  return { events: events.slice(0, 20), errors: errors.slice(0, 20) }
}

module.exports = { pushEvent, pushError, snapshot }
