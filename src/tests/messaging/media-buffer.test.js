'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { emptyBuffer, appendMessage, hasMedia, mergeToContent } = require('../../services/messaging/media-buffer')

test('accumulates multiple pictures across messages', () => {
  let b = emptyBuffer()
  b = appendMessage(b, { type: 'image', image: { id: 'img1' } })
  b = appendMessage(b, { type: 'image', image: { id: 'img2' } })
  b = appendMessage(b, { type: 'image', image: { id: 'img3' } })
  assert.deepEqual(b.images, ['img1', 'img2', 'img3'])
  const content = mergeToContent(b)
  assert.deepEqual(content.images, [{ wa_media_id: 'img1' }, { wa_media_id: 'img2' }, { wa_media_id: 'img3' }])
})

test('COMBO: a video + a screenshot + chat text merge into ONE case', () => {
  // The WhatsApp-group case: video (no spoken caption) + screenshot showing
  // "~AgentName +2348012345678" arrive together.
  let b = emptyBuffer()
  b = appendMessage(b, { type: 'video', video: { id: 'vid1' } })
  b = appendMessage(b, { type: 'image', image: { id: 'shot1' } })
  b = appendMessage(b, { type: 'text', text: { body: '~PropertyGuy +2348012345678' } })
  assert.equal(hasMedia(b), true)
  const content = mergeToContent(b)
  assert.deepEqual(content.video, { wa_media_id: 'vid1' })
  assert.deepEqual(content.images, [{ wa_media_id: 'shot1' }])
  assert.match(content.text, /\+2348012345678/)
})

test('a pasted URL is captured as content.url, not text', () => {
  let b = emptyBuffer()
  b = appendMessage(b, { type: 'text', text: { body: 'check this https://www.instagram.com/reel/ABC/' } })
  const content = mergeToContent(b)
  assert.equal(content.url, 'https://www.instagram.com/reel/ABC/')
})

test('a voice note alone is analysable (cross-channel input)', () => {
  let b = emptyBuffer()
  b = appendMessage(b, { type: 'audio', audio: { id: 'voice1' } })
  assert.equal(hasMedia(b), true)
  assert.equal(mergeToContent(b).audioWaId, 'voice1')
})

test('empty buffer has no media', () => {
  assert.equal(hasMedia(emptyBuffer()), false)
})
