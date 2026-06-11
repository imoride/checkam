'use strict'

const { Queue } = require('bullmq')
const connection = require('../config/redis')

const submissionQueue = new Queue('submissions', {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 100,
    removeOnFail: 1000
  }
})

const followUpQueue = new Queue('follow-ups', {
  connection,
  defaultJobOptions: {
    attempts: 2,
    removeOnComplete: 500,
    removeOnFail: 200
  }
})

const reportQueue = new Queue('reports', {
  connection,
  defaultJobOptions: { attempts: 3, removeOnComplete: 200, removeOnFail: 500 }
})

async function enqueueSubmission(payload) {
  return submissionQueue.add('process-submission', payload, { jobId: payload.message_id || undefined })
}

async function enqueueReport(payload) {
  return reportQueue.add('process-report', payload)
}

async function scheduleFollowUp(payload, delayMs = 24 * 60 * 60 * 1000) {
  return followUpQueue.add('follow-up-status', payload, { delay: delayMs })
}

module.exports = { submissionQueue, followUpQueue, reportQueue, enqueueSubmission, enqueueReport, scheduleFollowUp }
