'use strict'

const pino = require('pino')
const env = require('../config/env')

const logger = pino({
  level: env.NODE_ENV === 'production' ? 'info' : 'debug',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-hub-signature-256"]',
      'req.headers["x-paystack-signature"]',
      '*.access_token',
      '*.password',
      '*.user_phone'
    ],
    censor: '[redacted]'
  },
  transport:
    env.NODE_ENV === 'development'
      ? { target: 'pino-pretty', options: { colorize: true, singleLine: true } }
      : undefined
})

module.exports = logger
