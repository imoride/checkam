'use strict'

const Anthropic = require('@anthropic-ai/sdk')
const env = require('./env')

const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })

module.exports = { anthropic, model: env.CLAUDE_MODEL }
