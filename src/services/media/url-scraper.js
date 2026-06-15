'use strict'

const { execFile } = require('child_process')
const { promisify } = require('util')
const fs = require('fs')
const path = require('path')
const os = require('os')
const logger = require('../../utils/logger')
const env = require('../../config/env')

const execFileP = promisify(execFile)

const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

// One-shot helper: write the base64-decoded cookies.txt to disk on first use
// and cache the path so every yt-dlp call reuses it.
const cookieCache = {} // domain → path
function getCookiesFilePath(forUrl) {
  const u = (forUrl || '').toLowerCase()
  let kind, b64
  if (/tiktok\.com/.test(u)) {
    kind = 'tiktok'
    b64 = env.TIKTOK_COOKIES_B64
  } else {
    kind = 'instagram'
    b64 = env.INSTAGRAM_COOKIES_B64
  }
  if (!b64) return null
  if (cookieCache[kind]) return cookieCache[kind]
  try {
    const p = path.join(os.tmpdir(), `checkam-${kind}-cookies.txt`)
    const decoded = Buffer.from(b64, 'base64').toString('utf8')
    const expected = kind === 'tiktok' ? 'tiktok.com' : 'instagram.com'
    if (!decoded.includes(expected)) {
      logger.warn({ kind, expected }, `${kind.toUpperCase()}_COOKIES_B64 decoded content has no ${expected} entries — yt-dlp may still fail`)
    }
    fs.writeFileSync(p, decoded, { mode: 0o600 })
    cookieCache[kind] = p
    logger.info({ kind, path: p }, `${kind} cookies file initialised`)
    return p
  } catch (err) {
    logger.error({ err: err.message, kind }, 'failed to write cookies file')
    return null
  }
}

// Resolve short / share URLs (vt.tiktok.com, fb.watch, t.co) to their canonical
// form so the handle regex and yt-dlp both see /@user/video/ID.
async function resolveShortUrl(url) {
  if (!url) return url
  // Only short hosts need resolution; full URLs already canonical.
  if (!/(vt\.tiktok\.com|fb\.watch|t\.co|bit\.ly|vm\.tiktok\.com)/i.test(url)) return url
  try {
    const controller = new AbortController()
    const t = setTimeout(() => controller.abort(), 10000)
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': MOBILE_UA }
    })
    clearTimeout(t)
    const finalUrl = res.url || url
    logger.info({ from: url, to: finalUrl }, 'resolved short url')
    return finalUrl
  } catch (err) {
    logger.warn({ err: err.message, url }, 'short url resolution failed')
    return url
  }
}

const SOCIAL_REGEX = /(?:instagram\.com|facebook\.com|fb\.watch|tiktok\.com|twitter\.com|x\.com)\//i

function isSocialUrl(url) {
  return SOCIAL_REGEX.test(url || '')
}

async function ytdlpAvailable() {
  try {
    await execFileP('yt-dlp', ['--version'], { timeout: 5000 })
    return true
  } catch { return false }
}

async function ffmpegAvailable() {
  try {
    await execFileP('ffmpeg', ['-version'], { timeout: 5000 })
    return true
  } catch { return false }
}

async function downloadWithYtdlp(url, tmpDir) {
  const outTemplate = path.join(tmpDir, 'video.%(ext)s')
  const thumbPath = path.join(tmpDir, 'thumb.jpg')

  const args = [
    url,
    '-o', outTemplate,
    '--write-thumbnail',
    '--convert-thumbnails', 'jpg',
    '--no-playlist',
    '--max-filesize', '50M',
    '--socket-timeout', '30',
    '--retries', '2',
    '-f', 'best[filesize<50M]/best',
    '--no-check-certificates',
    '--user-agent', MOBILE_UA,
    '--add-header', 'Accept-Language:en-US,en;q=0.9'
  ]

  const cookies = getCookiesFilePath(url)
  if (cookies) args.push('--cookies', cookies)

  try {
    const { stderr } = await execFileP('yt-dlp', args, { timeout: 90000, cwd: tmpDir })
    if (stderr && /login required|rate-limit|HTTP Error 4\d\d/i.test(stderr)) {
      logger.warn({ stderr: stderr.slice(0, 400), url }, 'yt-dlp stderr indicates auth/rate-limit failure')
    }
  } catch (err) {
    logger.warn({ err: err.message.slice(0, 400), url, hasCookies: !!cookies }, 'yt-dlp download failed')
    return null
  }

  const files = fs.readdirSync(tmpDir)
  const videoFile = files.find((f) => /^video\.(mp4|webm|mkv|mov|avi)$/i.test(f))
  const thumbFile = files.find((f) => /thumb.*\.jpg$/i.test(f)) || files.find((f) => /\.(jpg|png|webp)$/i.test(f) && f !== videoFile)

  return {
    videoPath: videoFile ? path.join(tmpDir, videoFile) : null,
    thumbPath: thumbFile ? path.join(tmpDir, thumbFile) : null
  }
}

async function extractFrames(videoPath, tmpDir, count = 4) {
  const duration = await getVideoDuration(videoPath)
  if (!duration || duration < 1) return []

  const frames = []
  const interval = duration / (count + 1)

  for (let i = 1; i <= count; i++) {
    const ts = Math.floor(interval * i)
    const outPath = path.join(tmpDir, `frame_${i}.jpg`)
    try {
      await execFileP('ffmpeg', [
        '-ss', String(ts),
        '-i', videoPath,
        '-vframes', '1',
        '-q:v', '3',
        '-y',
        outPath
      ], { timeout: 15000 })
      if (fs.existsSync(outPath)) {
        frames.push(fs.readFileSync(outPath))
      }
    } catch (err) {
      logger.warn({ err: err.message, ts }, 'frame extraction failed')
    }
  }
  return frames
}

async function extractAudio(videoPath, tmpDir) {
  const outPath = path.join(tmpDir, 'audio.ogg')
  try {
    await execFileP('ffmpeg', [
      '-i', videoPath,
      '-vn', '-acodec', 'libopus', '-ar', '16000', '-ac', '1',
      '-t', '60',
      '-y', outPath
    ], { timeout: 30000 })
    if (fs.existsSync(outPath)) {
      return {
        buffer: fs.readFileSync(outPath),
        duration: await getAudioDuration(outPath)
      }
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'audio extraction failed')
  }
  return null
}

async function getVideoDuration(filePath) {
  try {
    const { stdout } = await execFileP('ffprobe', [
      '-v', 'quiet', '-print_format', 'json', '-show_format', filePath
    ], { timeout: 10000 })
    const info = JSON.parse(stdout)
    return parseFloat(info.format?.duration) || 0
  } catch { return 0 }
}

async function getAudioDuration(filePath) {
  return getVideoDuration(filePath)
}

async function scrapeOgImages(url) {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    const res = await fetch(url, {
      headers: {
        'User-Agent': MOBILE_UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      signal: controller.signal,
      redirect: 'follow'
    })
    clearTimeout(timeout)
    if (!res.ok) return { images: [], text: '', handle: null, platform: null }

    const html = await res.text()
    const images = []
    const ogImageMatches = html.matchAll(/property="og:image"\s+content="([^"]+)"/gi)
    for (const m of ogImageMatches) {
      try {
        const imgRes = await fetch(m[1], { timeout: 10000 })
        if (imgRes.ok) images.push(Buffer.from(await imgRes.arrayBuffer()))
      } catch { /* skip */ }
    }

    const descMatch = html.match(/property="og:description"\s+content="([^"]+)"/i)
    const titleMatch = html.match(/property="og:title"\s+content="([^"]+)"/i)

    // PLATFORM-SPECIFIC: pull the FULL caption + post date from the JSON blob
    // because og:description on TikTok/Instagram is the truncated 1-line preview
    // and never includes price text like "1.6M yearly" or phone numbers.
    let fullCaption = null
    let postedAt = null
    if (/tiktok\.com/i.test(url)) {
      const sigi = extractFromTikTokBlob(html)
      if (sigi?.desc) fullCaption = sigi.desc
      if (sigi?.createTime) postedAt = new Date(sigi.createTime * 1000).toISOString()
    } else if (/instagram\.com/i.test(url)) {
      const meta = extractFromInstagramBlob(html)
      if (meta?.caption) fullCaption = meta.caption
      if (meta?.taken_at) postedAt = new Date(meta.taken_at * 1000).toISOString()
    }

    const text = [titleMatch?.[1], fullCaption || descMatch?.[1]].filter(Boolean).join('\n')

    // Reserved Instagram/TikTok/X path segments that look like handles but aren't.
    // E.g. instagram.com/reel/XYZ -> "reel" is NOT the agent, it's the content type.
    const RESERVED_HANDLES = new Set([
      'reel', 'reels', 'p', 'tv', 'stories', 'story', 'explore', 'share',
      'video', 'watch', 'i', 'directory', 'accounts', 'web', 'tag', 'tags',
      'discover', 'live', 'embed', 'about', 'help', 'legal', 'home'
    ])
    let handle = null
    const extractionAttempts = []

    // tiktok.com/@precious_homes/video/123 — capture handle after the @
    const tikMatch = url.match(/tiktok\.com\/@([A-Za-z0-9._]+)/i)
    if (tikMatch && !RESERVED_HANDLES.has(tikMatch[1].toLowerCase())) {
      handle = tikMatch[1]
      extractionAttempts.push({ source: 'tiktok_path_at', hit: handle })
    } else if (tikMatch) {
      extractionAttempts.push({ source: 'tiktok_path_at', skipped_reserved: tikMatch[1] })
    }

    if (!handle) {
      const handleMatch = url.match(/(?:instagram\.com|x\.com|twitter\.com|facebook\.com)\/([^/?#]+)/i)
      if (handleMatch && !RESERVED_HANDLES.has(handleMatch[1].toLowerCase())) {
        handle = handleMatch[1]
        extractionAttempts.push({ source: 'url_path', hit: handle })
      } else if (handleMatch) {
        extractionAttempts.push({ source: 'url_path', skipped_reserved: handleMatch[1] })
      }
    }

    // For IG / TikTok / X reels and posts the handle isn't in the path.
    // Pull it from og:title, then fall back to alt:author / JSON blobs.
    const ogTitleStr = html.match(/property="og:title"\s+content="([^"]+)"/i)?.[1] || ''
    if (!handle && ogTitleStr) {
      const withAt = ogTitleStr.match(/@([A-Za-z0-9._]+)/)
      if (withAt) {
        handle = withAt[1]
        extractionAttempts.push({ source: 'og_title_at', hit: handle })
      } else {
        const xOnFormat = ogTitleStr.match(/^([A-Za-z0-9._]+)\s+on\s+(?:Instagram|Facebook|TikTok|X|Twitter)/i)
        if (xOnFormat) {
          handle = xOnFormat[1]
          extractionAttempts.push({ source: 'og_title_x_on_y', hit: handle })
        }
      }
    }
    // IG-specific JSON blob fallback. Look for "username":"..." in any inline JSON.
    if (!handle && /instagram\.com/i.test(url)) {
      const igUserMatch = html.match(/"username"\s*:\s*"([A-Za-z0-9._]+)"/)
      if (igUserMatch) {
        handle = igUserMatch[1]
        extractionAttempts.push({ source: 'ig_json_username', hit: handle })
      } else {
        const ownerMatch = html.match(/"owner"\s*:\s*\{\s*"username"\s*:\s*"([A-Za-z0-9._]+)"/)
        if (ownerMatch) {
          handle = ownerMatch[1]
          extractionAttempts.push({ source: 'ig_json_owner', hit: handle })
        }
      }
    }

    if (!handle) {
      const ogTitleSnippet = ogTitleStr.slice(0, 200)
      const htmlSnippet = html.slice(0, 400).replace(/\s+/g, ' ')
      logger.warn({
        url,
        platform_hint: /instagram/i.test(url) ? 'instagram' : /tiktok/i.test(url) ? 'tiktok' : 'other',
        attempts: extractionAttempts,
        og_title: ogTitleSnippet,
        html_snippet: htmlSnippet
      }, 'HANDLE EXTRACTION FAILED — no handle source matched')
    } else {
      logger.info({ url, handle, via: extractionAttempts.at(-1)?.source }, 'handle extracted')
    }

    let platform = null
    if (/instagram/i.test(url)) platform = 'instagram'
    else if (/facebook|fb\.watch/i.test(url)) platform = 'facebook'
    else if (/tiktok/i.test(url)) platform = 'tiktok'
    else if (/twitter|x\.com/i.test(url)) platform = 'x'

    logger.info({ url, platform, handle, textLen: text.length, hasCaption: !!fullCaption, postedAt }, 'og scrape result')
    return { images, text, handle, platform, postedAt }
  } catch (err) {
    logger.warn({ err: err.message, url }, 'og scrape failed')
    return { images: [], text: '', handle: null, platform: null, postedAt: null }
  }
}

// TikTok embeds the full video metadata in a JSON blob inside the page HTML.
// The full caption (with prices), createTime, and signature live here.
function extractFromTikTokBlob(html) {
  const universal = html.match(/<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]+?)<\/script>/)?.[1]
  const sigi = html.match(/<script[^>]*id="SIGI_STATE"[^>]*>([\s\S]+?)<\/script>/)?.[1]
  for (const blob of [universal, sigi]) {
    if (!blob) continue
    try {
      const parsed = JSON.parse(blob)
      const desc = deepFind(parsed, ['desc'])
      const createTime = deepFind(parsed, ['createTime', 'create_time'])
      if (desc || createTime) return { desc, createTime: Number(createTime) || null }
    } catch { /* ignore */ }
  }
  return null
}

// Instagram embeds GraphQL JSON. The post caption + timestamp live in
// edge_media_to_caption.edges[0].node.text and taken_at_timestamp.
function extractFromInstagramBlob(html) {
  // Modern IG inlines window.__additionalDataLoaded or a sharedData script.
  const additional = html.match(/window\.__additionalDataLoaded\(\s*['"][^'"]+['"]\s*,\s*({[\s\S]+?})\s*\);/)?.[1]
  const shared = html.match(/<script[^>]*type="application\/json"[^>]*>([\s\S]+?)<\/script>/g)
  const blobs = []
  if (additional) blobs.push(additional)
  if (shared) {
    for (const tag of shared) {
      const body = tag.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')
      blobs.push(body)
    }
  }
  for (const blob of blobs) {
    try {
      const parsed = JSON.parse(blob)
      const captionEdge = deepFind(parsed, ['edge_media_to_caption'])
      const taken_at = deepFind(parsed, ['taken_at_timestamp', 'taken_at'])
      const caption = captionEdge?.edges?.[0]?.node?.text
      if (caption || taken_at) return { caption, taken_at: Number(taken_at) || null }
    } catch { /* ignore */ }
  }
  return null
}

// Walk nested object/array looking for any of the named keys; return first hit.
function deepFind(obj, keys, depth = 0) {
  if (!obj || depth > 8) return null
  if (typeof obj !== 'object') return null
  for (const k of keys) {
    if (k in obj && obj[k] != null && typeof obj[k] !== 'object') return obj[k]
    if (k in obj && typeof obj[k] === 'object') return obj[k]  // for edge structures
  }
  for (const v of (Array.isArray(obj) ? obj : Object.values(obj))) {
    const hit = deepFind(v, keys, depth + 1)
    if (hit != null) return hit
  }
  return null
}

// Scrape lightweight account metadata from a social-media profile page.
// Best-effort: many platforms gate this behind auth, so we extract whatever the
// public HTML / OG tags expose (bio, follower count, post count, profile pic).
async function scrapeAccountMetadata({ url, handle, platform }) {
  if (!handle || !platform) return null

  const candidateUrls = buildProfileUrls(handle, platform)
  if (!candidateUrls.length) return null

  for (const profileUrl of candidateUrls) {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 15000)
      const res = await fetch(profileUrl, {
        headers: {
          'User-Agent': MOBILE_UA,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9'
        },
        signal: controller.signal,
        redirect: 'follow'
      })
      clearTimeout(timeout)
      if (!res.ok) {
        logger.warn({ status: res.status, profileUrl }, 'profile fetch non-200')
        continue
      }

      const html = await res.text()
      const parsed = parseAccountHtml(html, platform)
      // If we got any signal (bio / followers / hasProfilePic), use it.
      if (parsed && (parsed.bio || parsed.followerCount != null || parsed.hasProfilePic != null)) {
        logger.info({ profileUrl, bioLen: parsed.bio?.length || 0, platform }, 'profile scrape ok')
        return parsed
      }
    } catch (err) {
      logger.warn({ err: err.message, profileUrl }, 'profile scrape failed')
    }
  }
  return null
}

function buildProfileUrls(handle, platform) {
  const h = handle.replace(/^@/, '')
  switch (platform) {
    case 'instagram': return [
      `https://www.instagram.com/${h}/`,
      `https://www.instagram.com/${h}/?hl=en`
    ]
    case 'tiktok': return [
      `https://www.tiktok.com/@${h}`,
      `https://m.tiktok.com/@${h}`,
      `https://www.tiktok.com/@${h}?lang=en`
    ]
    case 'x':
    case 'twitter': return [
      `https://x.com/${h}`,
      `https://twitter.com/${h}`,
      `https://nitter.net/${h}`
    ]
    case 'facebook': return [
      `https://www.facebook.com/${h}`,
      `https://m.facebook.com/${h}`
    ]
    default: return []
  }
}

function parseAccountHtml(html, platform) {
  const result = {
    accountAgeDays: null,
    followerCount: null,
    postCount: null,
    hasProfilePic: null,
    bio: null
  }

  // OG tags + JSON-LD work across most platforms.
  const ogDesc = html.match(/property="og:description"\s+content="([^"]+)"/i)?.[1]
  const ogImage = html.match(/property="og:image"\s+content="([^"]+)"/i)?.[1]
  if (ogImage) result.hasProfilePic = !/anonymous|default|placeholder/i.test(ogImage)
  if (ogDesc) result.bio = ogDesc.slice(0, 280)

  // Instagram: "1,234 Followers, 567 Following, 89 Posts"
  if (platform === 'instagram' && ogDesc) {
    result.followerCount = parseCount(ogDesc.match(/([\d.,KM]+)\s+Followers/i)?.[1])
    result.postCount = parseCount(ogDesc.match(/([\d.,KM]+)\s+Posts?/i)?.[1])
  }

  // TikTok stores the real bio + signature inside their hydration JSON blob.
  // The og:description on a profile is usually "Username (@handle) on TikTok |
  // X.X Likes. Y.Y Followers. <bio first line>" — not always reliable.
  if (platform === 'tiktok') {
    if (ogDesc) {
      result.followerCount = parseCount(ogDesc.match(/([\d.,KM]+)\s+Followers/i)?.[1])
    }
    // Pull SIGI_STATE / UNIVERSAL_DATA blobs for full bio + signature.
    const universalBlob = html.match(/<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]+?)<\/script>/)?.[1]
    const sigiBlob = html.match(/<script[^>]*id="SIGI_STATE"[^>]*>([\s\S]+?)<\/script>/)?.[1]
    for (const blob of [universalBlob, sigiBlob]) {
      if (!blob) continue
      try {
        const parsed = JSON.parse(blob)
        // TikTok user info path varies — search recursively for signature/bioLink.
        const sig = deepFind(parsed, ['signature', 'bio', 'desc'])
        if (sig && typeof sig === 'string') {
          result.bio = sig.slice(0, 500)
          break
        }
      } catch { /* ignore parse errors */ }
    }
    // Fallback: meta name="description"
    if (!result.bio) {
      const metaDesc = html.match(/<meta\s+name="description"\s+content="([^"]+)"/i)?.[1]
      if (metaDesc) result.bio = metaDesc.slice(0, 500)
    }
  }

  // X / Twitter: JSON-LD `interactionStatistic` or visible counts.
  if (platform === 'x' || platform === 'twitter') {
    const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i)?.[1]
    if (jsonLd) {
      try {
        const parsed = JSON.parse(jsonLd)
        const stats = parsed?.author?.interactionStatistic
        if (Array.isArray(stats)) {
          for (const s of stats) {
            if (s.interactionType?.includes('Follow')) result.followerCount = Number(s.userInteractionCount) || result.followerCount
          }
        }
      } catch { /* ignore */ }
    }
  }

  return result
}

function parseCount(str) {
  if (!str) return null
  const s = str.replace(/,/g, '').toUpperCase()
  if (s.endsWith('K')) return Math.round(parseFloat(s) * 1000)
  if (s.endsWith('M')) return Math.round(parseFloat(s) * 1000000)
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'checkam-'))
}

function cleanTmpDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* best effort */ }
}

module.exports = {
  isSocialUrl, ytdlpAvailable, ffmpegAvailable,
  downloadWithYtdlp, extractFrames, extractAudio,
  scrapeOgImages, scrapeAccountMetadata, resolveShortUrl,
  makeTmpDir, cleanTmpDir
}
