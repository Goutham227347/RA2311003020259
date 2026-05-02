/*
 * Notification Routes
 * 
 * Maps URLs to controller handlers. Validation middleware runs
 * before each handler to catch bad input early.
 */

const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/notificationController');
const {
  validate,
  createNotificationSchema,
  bulkNotificationSchema,
  getNotificationsQuerySchema,
  priorityQuerySchema,
} = require('../utils/validator');

// GET /api/notifications — paginated list
router.get('/', validate(getNotificationsQuerySchema, 'query'), ctrl.getNotifications);

// POST /api/notifications — create one
router.post('/', validate(createNotificationSchema, 'body'), ctrl.createNotification);

// PATCH /api/notifications/:id/read — mark as read
router.patch('/:id/read', ctrl.markAsRead);

// POST /api/notifications/bulk — enqueue many at once
router.post('/bulk', validate(bulkNotificationSchema, 'body'), ctrl.bulkCreate);

// GET /api/notifications/priority — priority inbox (in-memory ranking)
router.get('/priority', validate(priorityQuerySchema, 'query'), ctrl.getPriorityInbox);

// GET /api/notifications/jobs/:id — bulk job status
router.get('/jobs/:id', ctrl.getJobStatus);

// GET /api/notifications/health — queue health check
router.get('/health', ctrl.getQueueHealth);

module.exports = router;
