'use strict'

const IORedis = require('ioredis')
const env = require('./env')

const connection = new IORedis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false
})

connection.on('error', (err) => {
  // eslint-disable-next-line no-console
  console.error('[redis] connection error', err.message)
})

module.exports = connection
