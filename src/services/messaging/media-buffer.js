'use strict'

// Accumulates the media a user sends across SEVERAL WhatsApp messages into ONE
// case, then merges it into a single `content` object for the submission
// pipeline. This is what powers:
//   - "I have a picture" → collect 1..N images until the user replies DONE
//   - the combo case → a video + screenshot(s) forwarded together become one
//     case, with all fingerprints merged before Layer 2 runs.
//
// Pure functions — no Redis, no timers — so the merge logic is unit-testable.

const URL_REGEX = /https?:\/\/\S+/i

function emptyBuffer() {
  return { images: [], video: null, audioWaId: null, url: null, texts: [] }
}

// Fold one inbound WhatsApp message into the buffer. Returns the new buffer.
function appendMessage(buffer, message) {
  const b = {
    images: [...(buffer.images || [])],
    video: buffer.video || null,
    audioWaId: buffer.audioWaId || null,
    url: buffer.url || null,
    texts: [...(buffer.texts || [])]
  }
  switch (message.type) {
    case 'image':
      if (message.image?.id) b.images.push(message.image.id)
      break
    case 'video':
      if (message.video?.id) b.video = message.video.id
      break
    case 'audio':
      if (message.audio?.id) b.audioWaId = message.audio.id
      break
    case 'text': {
      const body = message.text?.body || ''
      const m = body.match(URL_REGEX)
      if (m) b.url = m[0]
      else if (body.trim()) b.texts.push(body.trim())
      break
    }
    default:
      break
  }
  return b
}

// True once the buffer holds at least one analysable artefact.
function hasMedia(buffer) {
  return (buffer.images?.length || 0) > 0 || !!buffer.video || !!buffer.audioWaId || !!buffer.url
}

// Merge the buffer into the single `content` object resolveMedia() expects.
// All images + the video + audio + url + any caption text travel together, so
// the forensics pipeline fingerprints them as ONE listing (the combo merge).
function mergeToContent(buffer) {
  const content = {}
  if (buffer.images?.length) content.images = buffer.images.map((id) => ({ wa_media_id: id }))
  if (buffer.video) content.video = { wa_media_id: buffer.video }
  if (buffer.audioWaId) content.audioWaId = buffer.audioWaId
  if (buffer.url) content.url = buffer.url
  if (buffer.texts?.length) content.text = buffer.texts.join('\n')
  return content
}

module.exports = { emptyBuffer, appendMessage, hasMedia, mergeToContent, URL_REGEX }
