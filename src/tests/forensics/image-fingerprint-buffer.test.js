'use strict'

// Regression test for the "0 image_fingerprints ever" bug.
// compute() used `img.buffer || img` to unwrap inputs. A raw Node Buffer also
// exposes a `.buffer` property (its underlying ArrayBuffer), so that expression
// picked the ArrayBuffer for raw Buffers, failed Buffer.isBuffer(), and skipped
// EVERY image. The pipeline passes raw Buffers, so 100% of fingerprints were
// silently dropped. These tests lock in that BOTH input shapes fingerprint.

const test = require('node:test')
const assert = require('node:assert/strict')
const sharp = require('sharp')

const { compute } = require('../../services/forensics/image-fingerprint')

async function testJpeg() {
  const raw = Buffer.alloc(64 * 64 * 3)
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 37) % 256
  return sharp(raw, { raw: { width: 64, height: 64, channels: 3 } }).jpeg().toBuffer()
}

test('raw Buffer input produces a fingerprint (the regression)', async () => {
  const buf = await testJpeg()
  const out = await compute([buf])
  assert.equal(out.confidence, 100)
  assert.equal(out.value.length, 1)
  assert.ok(out.value[0].phash, 'phash should be present')
  assert.ok(out.value[0].dhash, 'dhash should be present')
})

test('wrapped { buffer, url } input still produces a fingerprint', async () => {
  const buf = await testJpeg()
  const out = await compute([{ buffer: buf, url: 'http://example.com/a.jpg' }])
  assert.equal(out.confidence, 100)
  assert.equal(out.value.length, 1)
  assert.equal(out.value[0].source_url, 'http://example.com/a.jpg')
})

test('mixed batch (raw + wrapped + junk) fingerprints the valid ones only', async () => {
  const buf = await testJpeg()
  const out = await compute([buf, { buffer: buf }, null, 'not-a-buffer', {}])
  assert.equal(out.value.length, 2, 'only the 2 real images should fingerprint')
  assert.equal(out.confidence, 100)
})

test('empty input yields confidence 0, no throw', async () => {
  const out = await compute([])
  assert.equal(out.confidence, 0)
  assert.deepEqual(out.value, [])
})
