'use strict'

// LAYER 1 — item 1: prove the scraper login account can NEVER be returned as a
// post author. This is the structural cookie-leak guard.

const test = require('node:test')
const assert = require('node:assert/strict')

const { pickPostAuthorHandle } = require('../../services/media/url-scraper')

const LOGIN = new Set(['owerri_declutter1'])

// A real logged-in Instagram reel page: the VIEWER (our login account) appears
// in the page's config JSON BEFORE the post owner. The naive "first username"
// match would leak owerri_declutter1; the guard must return the real owner.
const LOGGED_IN_HTML =
  '<script>{"config":{"viewer":{"username":"owerri_declutter1"}}}</script>' +
  '<meta property="og:title" content="Precious Homes (@precious_homes) on Instagram">' +
  '<script>{"shortcode_media":{"owner":{"username":"precious_homes"}}}</script>'

test('returns the POST owner, not the logged-in viewer account', () => {
  const { handle } = pickPostAuthorHandle({
    url: 'https://www.instagram.com/reel/DZceRsZgLB-/',
    html: LOGGED_IN_HTML,
    loginHandles: LOGIN
  })
  assert.equal(handle, 'precious_homes')
  assert.notEqual(handle, 'owerri_declutter1')
})

test('guard rejects the login account even if it is the ONLY username on the page', () => {
  // Worst case: the only username present is the login account (e.g. a private/
  // gated post). The guard must return null — never the login account.
  const html = '<script>{"viewer":{"username":"owerri_declutter1"}}</script>'
  const { handle, attempts } = pickPostAuthorHandle({
    url: 'https://www.instagram.com/reel/ABC/',
    html,
    loginHandles: LOGIN
  })
  assert.equal(handle, null)
  assert.ok(attempts.some((a) => a.rejected_login_account === 'owerri_declutter1'))
})

test('the post author still comes through when there is no login leak', () => {
  const { handle } = pickPostAuthorHandle({
    url: 'https://www.tiktok.com/@real_agent/video/123',
    html: '',
    loginHandles: LOGIN
  })
  assert.equal(handle, 'real_agent')
})
