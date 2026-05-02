/*
 * Queue Service (Bull / Redis-backed)
 * 
 * Instead of processing bulk notifications sequentially (which would be slow
 * and fragile), we push them onto a queue and let workers handle them async.
 * 
 * Bull gives us:
 *   - Persistent jobs (backed by Redis)
 *   - Retry with exponential backoff when things fail
 *   - Concurrency control
 *   - Job status tracking
 *   - Dead-letter queue for permanently failed jobs
 */

const Bull = require('bull');
const config = require('../config/env');
const { Log } = require('../../../logging_middleware/logger');

let queue = null;

// lazily create and return the queue singleton
function getNotificationQueue() {
  if (queue) return queue;

  queue = new Bull('notification-queue', {
    redis: {
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password || undefined,
      tls: config.redis.host && config.redis.host.includes('upstash.io') ? {} : undefined,
    },
    defaultJobOptions: {
      attempts: config.queue.retryAttempts,
      backoff: {
        type: 'exponential',
        delay: config.queue.retryDelayMs, // initial delay, doubles on each retry
      },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  });

  // log queue events so we have visibility into what's happening
  queue.on('error', (err) => {
    Log('backend', 'error', 'domain', `Queue error: ${err.message}`);
  });
  queue.on('active', (job) => {
    Log('backend', 'info', 'domain', `Job ${job.id} started (attempt ${job.attemptsMade + 1})`);
  });
  queue.on('completed', (job, result) => {
    Log('backend', 'info', 'domain', `Job ${job.id} done — inserted=${result?.inserted || 0}, failed=${result?.failed || 0}`);
  });
  queue.on('failed', (job, err) => {
    Log('backend', 'error', 'domain', `Job ${job.id} failed on attempt ${job.attemptsMade}: ${err.message}`);
  });
  queue.on('stalled', (jobId) => {
    Log('backend', 'warn', 'domain', `Job ${jobId} stalled — will be reprocessed`);
  });

  Log('backend', 'info', 'domain', 'Notification queue initialized');
  return queue;
}

// add a bulk notification job to the queue
async function enqueueBulkNotifications(notifications) {
  const q = getNotificationQueue();
  Log('backend', 'info', 'domain', `enqueueBulk: adding ${notifications.length} notifications to queue`);

  const job = await q.add('bulk-notifications', {
    notifications,
    enqueuedAt: new Date().toISOString(),
  });

  Log('backend', 'info', 'domain', `enqueueBulk: job ${job.id} created`);

  return {
    jobId: job.id,
    notificationCount: notifications.length,
    status: 'queued',
  };
}

// check how a specific job is doing
async function getJobStatus(jobId) {
  const q = getNotificationQueue();
  const job = await q.getJob(jobId);
  if (!job) return null;

  const state = await job.getState();
  return {
    jobId: job.id,
    state,
    progress: job.progress(),
    attemptsMade: job.attemptsMade,
    data: {
      notificationCount: job.data.notifications?.length || 0,
      enqueuedAt: job.data.enqueuedAt,
    },
    result: job.returnvalue,
    failedReason: job.failedReason,
    timestamps: {
      created: new Date(job.timestamp).toISOString(),
      processed: job.processedOn ? new Date(job.processedOn).toISOString() : null,
      finished: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
    },
  };
}

// get overall queue health numbers
async function getQueueHealth() {
  const q = getNotificationQueue();
  const [waiting, active, completed, failed, delayed] = await Promise.all([
    q.getWaitingCount(),
    q.getActiveCount(),
    q.getCompletedCount(),
    q.getFailedCount(),
    q.getDelayedCount(),
  ]);
  return { waiting, active, completed, failed, delayed };
}

async function closeQueue() {
  if (queue) {
    await queue.close();
    Log('backend', 'info', 'domain', 'Queue closed');
    queue = null;
  }
}

module.exports = { getNotificationQueue, enqueueBulkNotifications, getJobStatus, getQueueHealth, closeQueue };
