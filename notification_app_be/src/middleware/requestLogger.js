// Request Logger Middleware
// Logs every incoming request and its response (method, path, status, duration)

const { Log } = require('../../../logging_middleware/logger');

function requestLogger(req, res, next) {
  const start = Date.now();

  // generate a simple request ID for tracing
  const reqId = req.headers['x-request-id'] 
    || `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  req.requestId = reqId;

  Log('backend', 'info', 'middleware', `→ [${reqId}] ${req.method} ${req.originalUrl}`);

  // log again when the response finishes
  res.on('finish', () => {
    const ms = Date.now() - start;
    const logLevel = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    Log('backend', logLevel, 'middleware', `← [${reqId}] ${req.method} ${req.originalUrl} ${res.statusCode} (${ms}ms)`);
  });

  next();
}

module.exports = { requestLogger };
