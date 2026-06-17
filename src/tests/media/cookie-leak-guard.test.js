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

test('guard rejects the login account even when an author-bound source yields it', () => {
  // Defence in depth: if the login account somehow surfaces from an author-bound
  // source (here og:title "X on Instagram"), the denylist guard still nulls it.
  const html = '<meta property="og:title" content="owerri_declutter1 on Instagram">'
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

// BUG 2: a failed/login-walled fetch where the ONLY username is the viewer and
// there is NO post owner. Even with an EMPTY denylist (env not set), extraction
// must return null — never the bare viewer username. This is the structural fix
// (the bare-"username" fallback was removed), independent of SCRAPER_LOGIN_HANDLES.
test('failed fetch (no owner, only viewer username) → handle null even with NO denylist', () => {
  const loginWallHtml = '<script>{"config":{"viewer":{"username":"owerri_declutter1"}}}</script>'
  const { handle } = pickPostAuthorHandle({
    url: 'https://www.instagram.com/reel/DZceRsZgLB-/',
    html: loginWallHtml,
    loginHandles: new Set() // env NOT armed — structural fix must still hold
  })
  assert.equal(handle, null)
})
