// Global Error Handler
// Catches anything that falls through the route handlers

const { Log } = require('../../../logging_middleware/logger');

function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || err.status || 500;
  const message = err.message || 'Internal Server Error';

  Log('backend', 'error', 'middleware', 
    `errorHandler: ${req.method} ${req.originalUrl} — ${statusCode} ${message}`
  );

  res.status(statusCode).json({
    success: false,
    error: statusCode >= 500 ? 'Internal Server Error' : 'Request Error',
    message,
    // include stack trace in development only — never in production
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
}

module.exports = { errorHandler };
