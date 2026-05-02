// Auth Middleware
// Checks for a Bearer token on protected routes

const { Log } = require('../../../logging_middleware/logger');

function authMiddleware(req, res, next) {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    Log('backend', 'warn', 'middleware', `Unauthorized: ${req.method} ${req.originalUrl} — no Bearer token`);
    return res.status(401).json({
      success: false,
      error: 'Unauthorized',
      message: 'Missing Authorization header. Expected: Bearer <token>',
    });
  }

  const token = header.split(' ')[1];
  if (!token || !token.trim()) {
    Log('backend', 'warn', 'middleware', `Unauthorized: ${req.method} ${req.originalUrl} — empty token`);
    return res.status(401).json({
      success: false,
      error: 'Unauthorized',
      message: 'Bearer token is empty',
    });
  }

  req.authToken = token;
  next();
}

module.exports = { authMiddleware };
