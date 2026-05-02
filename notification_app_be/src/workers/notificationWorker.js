/*
 * Notification Worker
 * 
 * Processes bulk notification jobs from the Bull queue.
 * When a bulk job comes in, we insert the notifications in chunks
 * so we don't eat up all the memory on a massive batch.
 * 
 * Retry is handled by Bull itself — if this worker throws,
 * Bull will retry the job up to 3 times with exponential backoff.
 */

const { getNotificationQueue } = require('../services/queueService');
const { bulkInsertNotifications } = require('../services/notificationService');
const config = require('../config/env');
const { Log } = require('../../../logging_middleware/logger');

function startNotificationWorker() {
  const queue = getNotificationQueue();
  const concurrency = config.queue.concurrency;

  Log('backend', 'info', 'domain', `startNotificationWorker: concurrency=${concurrency}`);

  queue.process('bulk-notifications', concurrency, async (job) => {
    const { notifications, enqueuedAt } = job.data;
    Log('backend', 'info', 'domain', 
      `worker: processing job ${job.id} — ${notifications.length} notifications (queued at ${enqueuedAt})`
    );

    try {
      await job.progress(10);
      const insertResult = await bulkInsertNotifications(notifications);
      await job.progress(100);

      Log('backend', 'info', 'domain', 
        `worker: job ${job.id} complete — inserted=${insertResult.inserted}, failed=${insertResult.failed}`
      );
      return insertResult;
    } catch (err) {
      Log('backend', 'error', 'domain', `worker: job ${job.id} failed — ${err.message}`);
      throw err; // Bull handles the retry
    }
  });

  Log('backend', 'info', 'domain', 'Notification worker is listening for jobs');
}

module.exports = { startNotificationWorker };
