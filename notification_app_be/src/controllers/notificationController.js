/*
 * Notification Controller
 * 
 * All the notification-related endpoints live here.
 * Delegates to notificationService, priorityService, and queueService.
 */

const notificationService = require('../services/notificationService');
const priorityService = require('../services/priorityService');
const queueService = require('../services/queueService');
const { Log } = require('../../../logging_middleware/logger');

// GET /api/notifications?studentId=X&isRead=false&limit=20&cursor=...
async function getNotifications(req, res, next) {
  const { studentId } = req.query;
  Log('backend', 'info', 'controller', `getNotifications: fetching for student=${studentId}`);

  try {
    const { isRead, type, cursor, limit } = req.query;

    const notificationPage = await notificationService.getNotifications({
      studentId,
      isRead: isRead !== undefined ? (isRead === 'true' || isRead === true) : undefined,
      type,
      cursor,
      limit: parseInt(limit, 10) || undefined,
    });

    Log('backend', 'info', 'controller', `getNotifications: returning ${notificationPage.count} items`);

    res.status(200).json({
      success: true,
      data: notificationPage,
    });
  } catch (err) {
    Log('backend', 'error', 'controller', `getNotifications: failed — ${err.message}`);
    next(err);
  }
}

// POST /api/notifications — create a single notification
async function createNotification(req, res, next) {
  Log('backend', 'info', 'controller', `createNotification: type=${req.body.type}, student=${req.body.studentId}`);

  try {
    const savedNotification = await notificationService.createNotification(req.body);
    Log('backend', 'info', 'controller', `createNotification: created id=${savedNotification._id}`);

    res.status(201).json({
      success: true,
      message: 'Notification created successfully',
      data: savedNotification,
    });
  } catch (err) {
    Log('backend', 'error', 'controller', `createNotification: failed — ${err.message}`);
    next(err);
  }
}

// PATCH /api/notifications/:id/read
async function markAsRead(req, res, next) {
  const notificationId = req.params.id;
  Log('backend', 'info', 'controller', `markAsRead: marking ${notificationId} as read`);

  try {
    const updatedNotification = await notificationService.markAsRead(notificationId);

    if (!updatedNotification) {
      Log('backend', 'warn', 'controller', `markAsRead: notification ${notificationId} doesn't exist`);
      return res.status(404).json({
        success: false,
        error: 'Not Found',
        message: `Notification with id ${notificationId} not found`,
      });
    }

    Log('backend', 'info', 'controller', `markAsRead: ${notificationId} marked as read`);
    res.status(200).json({
      success: true,
      message: 'Notification marked as read',
      data: updatedNotification,
    });
  } catch (err) {
    Log('backend', 'error', 'controller', `markAsRead: failed — ${err.message}`);
    next(err);
  }
}

// POST /api/notifications/bulk — enqueue a batch for async processing
async function bulkCreate(req, res, next) {
  const count = req.body.notifications?.length || 0;
  Log('backend', 'info', 'controller', `bulkCreate: enqueuing ${count} notifications`);

  try {
    const jobInfo = await queueService.enqueueBulkNotifications(req.body.notifications);
    Log('backend', 'info', 'controller', `bulkCreate: job enqueued, jobId=${jobInfo.jobId}`);

    // 202 because the work happens asynchronously
    res.status(202).json({
      success: true,
      message: 'Bulk notifications enqueued for processing',
      data: jobInfo,
    });
  } catch (err) {
    Log('backend', 'error', 'controller', `bulkCreate: failed — ${err.message}`);
    next(err);
  }
}

// GET /api/notifications/priority?studentId=X&topN=10
// computes priority scores in-memory (no DB ranking)
async function getPriorityInbox(req, res, next) {
  Log('backend', 'info', 'controller', `getPriorityInbox: computing for student=${req.query.studentId}`);

  try {
    const { studentId, topN, userPreferences } = req.query;

    // userPreferences comes as a JSON string in the query param
    let parsedPrefs;
    if (userPreferences) {
      try {
        parsedPrefs = JSON.parse(userPreferences);
      } catch (_) {
        return res.status(400).json({
          success: false,
          error: 'Validation Error',
          message: 'userPreferences must be a valid JSON string',
        });
      }
    }

    const inboxResult = await priorityService.getPriorityInbox({
      studentId,
      topN: parseInt(topN, 10) || 10,
      userPreferences: parsedPrefs,
    });

    Log('backend', 'info', 'controller', `getPriorityInbox: returning top ${inboxResult.notifications.length} notifications`);

    res.status(200).json({ success: true, data: inboxResult });
  } catch (err) {
    Log('backend', 'error', 'controller', `getPriorityInbox: failed — ${err.message}`);
    next(err);
  }
}

// GET /api/notifications/jobs/:id — check status of a bulk job
async function getJobStatus(req, res, next) {
  const jobId = req.params.id;
  Log('backend', 'info', 'controller', `getJobStatus: checking job ${jobId}`);

  try {
    const jobStatus = await queueService.getJobStatus(jobId);

    if (!jobStatus) {
      return res.status(404).json({
        success: false,
        error: 'Not Found',
        message: `Job ${jobId} not found`,
      });
    }

    res.status(200).json({ success: true, data: jobStatus });
  } catch (err) {
    Log('backend', 'error', 'controller', `getJobStatus: failed — ${err.message}`);
    next(err);
  }
}

// GET /api/notifications/health — queue health metrics
async function getQueueHealth(req, res, next) {
  Log('backend', 'debug', 'controller', 'getQueueHealth: checking queue metrics');

  try {
    const healthMetrics = await queueService.getQueueHealth();
    res.status(200).json({
      success: true,
      data: { queue: 'notification-queue', ...healthMetrics },
    });
  } catch (err) {
    Log('backend', 'error', 'controller', `getQueueHealth: failed — ${err.message}`);
    next(err);
  }
}

module.exports = {
  getNotifications,
  createNotification,
  markAsRead,
  bulkCreate,
  getPriorityInbox,
  getJobStatus,
  getQueueHealth,
};
