'use strict'

const env = require('./config/env')
const logger = require('./utils/logger')

async function build() {
  const Fastify = require('fastify')
  const app = Fastify({
    logger: false,
    bodyLimit: 10 * 1024 * 1024, // 10 MB JSON; multipart has its own limit
    trustProxy: true
  })

  // Capture raw body for HMAC verification on webhook routes.
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (req, body, done) => {
      try {
        req.rawBody = body
        done(null, body.length ? JSON.parse(body) : {})
      } catch (err) {
        err.statusCode = 400
        done(err, undefined)
      }
    }
  )

  await app.register(require('@fastify/sensible'))
  await app.register(require('@fastify/cors'), {
    origin: [
      'https://checkam.ng',
      'https://admin.checkam.ng',
      'https://checkam-admin.onrender.com',
      /localhost/
    ],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS']
  })

  app.get('/health', async () => ({
    status: 'ok',
    service: 'checkam',
    env: env.NODE_ENV,
    time: new Date().toISOString()
  }))

  await app.register(require('./routes/webhooks/whatsapp'))
  await app.register(require('./routes/webhooks/paystack'))
  await app.register(require('./routes/diagnose'))

  // Admin routes are isolated in their own try so a missing dep can never take
  // down the whole bot. If admin fails to register, the WhatsApp webhook still works.
  try {
    await app.register(require('./routes/admin'))
  } catch (err) {
    logger.error({ err: err.message }, 'admin route registration failed — continuing without admin')
  }

  app.setErrorHandler((err, req, reply) => {
    logger.error({ err: err.message, url: req.url }, 'unhandled error')
    reply.code(err.statusCode || 500).send({
      error: env.NODE_ENV === 'production' ? 'internal_error' : err.message
    })
  })

  return app
}

async function start() {
  const app = await build()
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' })
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'checkam listening')
    logStartupHealth()
  } catch (err) {
    logger.error({ err: err.message }, 'failed to start')
    process.exit(1)
  }
}

async function logStartupHealth() {
  const warnings = []
  if (!env.REPLICATE_API_TOKEN || !env.REPLICATE_VOICE_MODEL) {
    warnings.push('Voice provider not configured (REPLICATE_API_TOKEN / REPLICATE_VOICE_MODEL) — scammer voice DB is DISABLED.')
  }
  if (!env.RESEND_API_KEY) {
    warnings.push('RESEND_API_KEY not set — admin password reset emails will fail.')
  }
  if (env.NODE_ENV === 'production' && env.BASE_URL.startsWith('http://localhost')) {
    warnings.push('BASE_URL still points to localhost in production — Paystack callbacks will break.')
  }
  if (!env.INSTAGRAM_COOKIES_B64 && !env.INSTAGRAM_COOKIES_BUCKET_PATH) {
    warnings.push('No Instagram cookies (INSTAGRAM_COOKIES_BUCKET_PATH or _B64) — Instagram Reel downloads will fail (anon downloads blocked).')
  }
  if (!env.TIKTOK_COOKIES_B64 && !env.TIKTOK_COOKIES_BUCKET_PATH) {
    warnings.push('No TikTok cookies (TIKTOK_COOKIES_BUCKET_PATH or _B64) — TikTok downloads may fail when the captcha interstitial triggers.')
  }

  // Verify the binaries the media pipeline depends on are actually callable.
  try {
    const scraper = require('./services/media/url-scraper')
    const [ytdlp, ffmpeg, fpcalc] = await Promise.all([
      scraper.ytdlpAvailable(),
      scraper.ffmpegAvailable(),
      require('./services/forensics/audio-fingerprint').fpcalcAvailable()
    ])
    if (!ytdlp)  warnings.push('yt-dlp NOT installed — social URL video downloads will fail.')
    if (!ffmpeg) warnings.push('ffmpeg NOT installed — frame & audio extraction will fail.')
    if (!fpcalc) warnings.push('fpcalc (libchromaprint-tools) NOT installed — audio fingerprint will fall back to weak hash.')

    // Actively fingerprint a tiny generated image so we KNOW image pHash works
    // end-to-end on this instance (catches sharp load failures AND code bugs).
    let imageFpOk = false
    try {
      const sharp = require('sharp')
      const raw = Buffer.alloc(16 * 16 * 3)
      for (let i = 0; i < raw.length; i++) raw[i] = (i * 37) % 256
      const probeJpeg = await sharp(raw, { raw: { width: 16, height: 16, channels: 3 } }).jpeg().toBuffer()
      const fp = await require('./services/forensics/image-fingerprint').compute([probeJpeg])
      imageFpOk = fp.confidence === 100 && fp.value.length === 1
    } catch (e) {
      logger.error({ err: e.message }, 'image fingerprint probe threw')
    }
    if (!imageFpOk) warnings.push('Image fingerprinting BROKEN — sharp failed to load or compute returned empty. Image pHash matching is disabled.')

    logger.info({ ytdlp, ffmpeg, fpcalc, imageFpOk }, 'media binary availability')
  } catch (err) {
    logger.error({ err: err.message }, 'failed to probe media binaries')
  }

  for (const w of warnings) logger.warn({ healthcheck: true }, w)
  if (!warnings.length) logger.info('startup health: all critical envs and binaries present')
}

if (require.main === module) start()

module.exports = { build }
