/*
 * Input Validation (Joi)
 * 
 * All the validation schemas live here. The validate() function
 * is a generic middleware factory — you pass it a schema and a source
 * (body/query/params) and it returns an Express middleware.
 */

const Joi = require('joi');

const NOTIFICATION_TYPES = ['academic', 'event', 'deadline', 'social', 'administrative'];

// for POST /api/notifications
const createNotificationSchema = Joi.object({
  studentId: Joi.string().trim().required().messages({
    'any.required': 'studentId is required',
  }),
  type: Joi.string().valid(...NOTIFICATION_TYPES).required().messages({
    'any.only': `type must be one of: ${NOTIFICATION_TYPES.join(', ')}`,
  }),
  message: Joi.string().trim().min(1).max(2000).required(),
  metadata: Joi.object().optional(),
});

// for POST /api/notifications/bulk
const bulkNotificationSchema = Joi.object({
  notifications: Joi.array()
    .items(createNotificationSchema)
    .min(1)
    .max(10000)
    .required()
    .messages({
      'array.min': 'Need at least one notification',
      'array.max': 'Max 10,000 notifications per bulk request',
    }),
});

// for GET /api/notifications
const getNotificationsQuerySchema = Joi.object({
  studentId: Joi.string().trim().required(),
  isRead: Joi.boolean().optional(),
  type: Joi.string().valid(...NOTIFICATION_TYPES).optional(),
  cursor: Joi.string().optional(),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

// for GET /api/notifications/priority
const priorityQuerySchema = Joi.object({
  studentId: Joi.string().trim().required(),
  topN: Joi.number().integer().min(1).max(100).default(10),
  userPreferences: Joi.object().pattern(
    Joi.string(),
    Joi.number().min(0).max(10)
  ).optional(),
});

// auth schemas
const registerSchema = Joi.object({
  clientId: Joi.string().trim().optional(),
  clientSecret: Joi.string().trim().optional(),
});

const authSchema = Joi.object({
  clientId: Joi.string().trim().required(),
  clientSecret: Joi.string().trim().required(),
});

/**
 * validate(schema, source)
 * 
 * Returns an Express middleware that validates req[source] against the schema.
 * Strips unknown fields and returns all errors at once (not just the first one).
 */
function validate(schema, source = 'body') {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[source], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const messages = error.details.map(d => d.message);
      return res.status(400).json({
        success: false,
        error: 'Validation Error',
        details: messages,
      });
    }

    req[source] = value; // replace with sanitized values
    next();
  };
}

module.exports = {
  createNotificationSchema,
  bulkNotificationSchema,
  getNotificationsQuerySchema,
  priorityQuerySchema,
  registerSchema,
  authSchema,
  validate,
  NOTIFICATION_TYPES,
};
