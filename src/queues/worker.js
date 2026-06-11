'use strict'

const { Worker } = require('bullmq')
const connection = require('../config/redis')
const logger = require('../utils/logger')

const { processSubmission } = require('./submission-processor')
const { processReport } = require('./report-processor')
const { processFollowUp } = require('./follow-up')

const opts = { connection, concurrency: 4 }

const submissionWorker = new Worker('submissions', async (job) => processSubmission(job), opts)
const reportWorker = new Worker('reports', async (job) => processReport(job), opts)
const followUpWorker = new Worker('follow-ups', async (job) => processFollowUp(job), { ...opts, concurrency: 2 })

for (const w of [submissionWorker, reportWorker, followUpWorker]) {
  w.on('failed', (job, err) => logger.error({ jobId: job?.id, err: err.message }, `${w.name} job failed`))
  w.on('completed', (job) => logger.debug({ jobId: job.id, name: w.name }, 'job completed'))
}

process.on('SIGTERM', async () => {
  logger.info('worker shutdown')
  await Promise.allSettled([submissionWorker.close(), reportWorker.close(), followUpWorker.close()])
  process.exit(0)
})

logger.info('checkam worker started — submissions, reports, follow-ups')
