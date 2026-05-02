/*
 * Auth Controller
 * 
 * Handles the register and authenticate endpoints.
 * All the real logic lives in authService — this just handles HTTP.
 */

const authService = require('../services/authService');
const { Log } = require('../../../logging_middleware/logger');

// POST /api/auth/register
async function registerHandler(req, res, next) {
  Log('backend', 'info', 'controller', 'registerHandler: starting client registration');

  try {
    const registrationResult = await authService.register();
    Log('backend', 'info', 'controller', `registerHandler: registered clientId=${registrationResult.clientId}`);

    res.status(201).json({
      success: true,
      message: 'Client registered successfully',
      data: {
        clientId: registrationResult.clientId,
        // not sending clientSecret back in the response — that would be a security issue
      },
    });
  } catch (err) {
    Log('backend', 'error', 'controller', `registerHandler: registration failed — ${err.message}`);
    next(err);
  }
}

// POST /api/auth/authenticate
async function authenticateHandler(req, res, next) {
  Log('backend', 'info', 'controller', 'authenticateHandler: requesting access token');

  try {
    const accessToken = await authService.authenticate();
    Log('backend', 'info', 'controller', 'authenticateHandler: got access token successfully');

    res.status(200).json({
      success: true,
      message: 'Authentication successful',
      data: { accessToken },
    });
  } catch (err) {
    Log('backend', 'error', 'controller', `authenticateHandler: auth failed — ${err.message}`);
    next(err);
  }
}

// GET /api/auth/status — quick check if we're authenticated
async function statusHandler(req, res) {
  const creds = authService.getCredentials();

  res.status(200).json({
    success: true,
    data: {
      hasClientId: !!creds.clientId,
      hasAccessToken: !!creds.accessToken,
    },
  });
}

module.exports = { registerHandler, authenticateHandler, statusHandler };
