// Rate Limiter
// Protects the API from abuse — configurable window and max requests

const rateLimit = require('express-rate-limit');
const config = require('../config/env');
const { Log } = require('../../../logging_middleware/logger');

const rateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too Many Requests',
    message: `Slow down! Max ${config.rateLimit.maxRequests} requests per ${config.rateLimit.windowMs / 60000} minutes.`,
  },
  handler: (req, res, next, options) => {
    Log('backend', 'warn', 'middleware', `Rate limit hit: ${req.ip} on ${req.method} ${req.originalUrl}`);
    res.status(options.statusCode).json(options.message);
  },
});

module.exports = { rateLimiter };
