'use strict'

const fs = require('fs')
const logger = require('../../utils/logger')
const waDownload = require('./whatsapp-download')
const scraper = require('./url-scraper')

async function resolveMedia(content) {
  const out = {
    text: content.text || '',
    images: [],
    videoFrames: [],
    audioUrl: null,
    audioBytes: null,
    audioDuration: null,
    video: null,
    url: content.url || null,
    handle: null,
    platform: null,
    account: null,
    postedAt: null,
    platformMeta: null
  }

  try {
    if (content.url && scraper.isSocialUrl(content.url)) {
      // Expand short URLs (vt.tiktok.com, fb.watch) BEFORE download + handle
      // extraction so /@user/video/ID becomes visible to both.
      const resolvedUrl = await scraper.resolveShortUrl(content.url)
      if (resolvedUrl && resolvedUrl !== content.url) {
        out.url = resolvedUrl
        logger.info({ original: content.url, resolved: resolvedUrl }, 'expanded short url for media pipeline')
      }
      await resolveFromUrl(out.url, out)
    }

    if (content.images) {
      await resolveWaImages(content.images, out)
    }

    if (content.video?.wa_media_id) {
      await resolveWaVideo(content.video.wa_media_id, out)
    }

    if (content.audioWaId) {
      await resolveWaAudio(content.audioWaId, out)
    }
  } catch (err) {
    logger.error({ err: err.message }, 'media pipeline error')
  }

  logger.info({
    images: out.images.length,
    frames: out.videoFrames.length,
    hasAudio: !!out.audioBytes,
    handle: out.handle,
    platform: out.platform
  }, 'media pipeline resolved')

  return out
}

async function resolveFromUrl(url, out) {
  const hasYtdlp = await scraper.ytdlpAvailable()
  const hasFfmpeg = await scraper.ffmpegAvailable()

  if (hasYtdlp) {
    const tmpDir = scraper.makeTmpDir()
    try {
      const dl = await scraper.downloadWithYtdlp(url, tmpDir)
      if (dl) {
        if (dl.thumbPath && fs.existsSync(dl.thumbPath)) {
          out.images.push(fs.readFileSync(dl.thumbPath))
        }

        if (dl.videoPath && hasFfmpeg) {
          const frames = await scraper.extractFrames(dl.videoPath, tmpDir, 4)
          out.videoFrames.push(...frames)

          const audio = await scraper.extractAudio(dl.videoPath, tmpDir)
          if (audio) {
            out.audioBytes = audio.buffer
            out.audioDuration = audio.duration
          }

          out.video = { localPath: dl.videoPath, frameCount: frames.length }
        }
      }
    } finally {
      scraper.cleanTmpDir(tmpDir)
    }
  }

  const og = await scraper.scrapeOgImages(url)
  if (og.text) out.text = [out.text, og.text].filter(Boolean).join('\n')
  if (og.handle) out.handle = og.handle
  if (og.platform) out.platform = og.platform
  if (og.postedAt) out.postedAt = og.postedAt
  for (const imgBuf of og.images) {
    if (!out.images.some((existing) => existing.length === imgBuf.length)) {
      out.images.push(imgBuf)
    }
  }

  if (/instagram/i.test(url)) out.platform = out.platform || 'instagram'
  else if (/facebook|fb\.watch/i.test(url)) out.platform = out.platform || 'facebook'
  else if (/tiktok/i.test(url)) out.platform = out.platform || 'tiktok'
  else if (/twitter|x\.com/i.test(url)) out.platform = out.platform || 'x'

  if (out.handle && out.platform) {
    out.account = await scraper.scrapeAccountMetadata({
      url, handle: out.handle, platform: out.platform
    })
  }
}

async function resolveWaImages(images, out) {
  for (const img of images) {
    if (img.wa_media_id) {
      try {
        const { buffer } = await waDownload.downloadMedia(img.wa_media_id)
        out.images.push(buffer)
      } catch (err) {
        logger.warn({ err: err.message, id: img.wa_media_id }, 'wa image download failed')
      }
    } else if (Buffer.isBuffer(img)) {
      out.images.push(img)
    }
  }
}

async function resolveWaVideo(mediaId, out) {
  try {
    const { buffer } = await waDownload.downloadMedia(mediaId)
    const hasFfmpeg = await scraper.ffmpegAvailable()
    if (hasFfmpeg) {
      const tmpDir = scraper.makeTmpDir()
      try {
        const tmpPath = require('path').join(tmpDir, 'wa_video.mp4')
        fs.writeFileSync(tmpPath, buffer)
        const frames = await scraper.extractFrames(tmpPath, tmpDir, 4)
        out.videoFrames.push(...frames)
        const audio = await scraper.extractAudio(tmpPath, tmpDir)
        if (audio) {
          out.audioBytes = audio.buffer
          out.audioDuration = audio.duration
        }
        out.video = { localPath: tmpPath, frameCount: frames.length }
      } finally {
        scraper.cleanTmpDir(tmpDir)
      }
    }
  } catch (err) {
    logger.warn({ err: err.message, mediaId }, 'wa video download failed')
  }
}

async function resolveWaAudio(mediaId, out) {
  try {
    const { buffer } = await waDownload.downloadMedia(mediaId)
    out.audioBytes = buffer
    out.audioDuration = null
  } catch (err) {
    logger.warn({ err: err.message, mediaId }, 'wa audio download failed')
  }
}

module.exports = { resolveMedia }
