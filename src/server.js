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
  } catch (err) {
    logger.error({ err: err.message }, 'failed to start')
    process.exit(1)
  }
}

if (require.main === module) start()

module.exports = { build }
