'use strict'

async function plugin(fastify) {
  await fastify.register(require('./auth'))
  await fastify.register(require('./stats'))
  await fastify.register(require('./submissions'))
  await fastify.register(require('./agents'))
  await fastify.register(require('./seeding'))
  await fastify.register(require('./health'))
  await fastify.register(require('./scammers'))
}

module.exports = plugin
