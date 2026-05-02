/*
 * Logging Middleware
 * 
 * This is the central logging module for the entire app.
 * Every module must use Log() instead of console.log.
 * 
 * How it works:
 *   1. Validates the stack/level/package against allowed values
 *   2. Sends a POST to /evaluation-service/logs with the Bearer token
 *   3. Also writes to stderr locally so we can always see what's going on
 *   4. If the API call fails, we just swallow the error — we never want
 *      logging to crash the actual application
 */

const axios = require('axios');
const config = require('../src/config/env');

// these are the only valid values for each parameter
const ALLOWED_STACKS = ['backend', 'frontend'];
const ALLOWED_LEVELS = ['debug', 'info', 'warn', 'error', 'fatal'];

const ALLOWED_PACKAGES = {
  backend: ['cache', 'controller', 'cron_job', 'db', 'domain'],
  frontend: ['api', 'component', 'hook', 'page', 'state', 'style'],
  both: ['auth', 'config', 'middleware', 'utils'],
};

// pre-compute valid packages per stack so we can do O(1) lookups later
const validPackagesForStack = {};
ALLOWED_STACKS.forEach(stack => {
  validPackagesForStack[stack] = new Set([
    ...ALLOWED_PACKAGES[stack],
    ...ALLOWED_PACKAGES.both,
  ]);
});

// token gets injected by authService after login — avoids circular deps
let currentToken = '';

function setLoggerToken(token) {
  currentToken = token;
}

function getToken() {
  return currentToken || config.evaluationService.accessToken || '';
}

/**
 * Log(stack, level, packageName, message)
 * 
 * Main logging function. Call this everywhere instead of console.log.
 * It validates inputs, writes locally, and forwards to the evaluation service.
 */
async function Log(stack, level, packageName, message) {
  try {
    // validate and fallback if someone passes garbage
    if (!ALLOWED_STACKS.includes(stack)) {
      localLog('warn', `Invalid stack "${stack}", defaulting to "backend"`);
      stack = 'backend';
    }
    if (!ALLOWED_LEVELS.includes(level)) {
      localLog('warn', `Invalid level "${level}", defaulting to "info"`);
      level = 'info';
    }
    if (!validPackagesForStack[stack].has(packageName)) {
      localLog('warn', `Invalid package "${packageName}" for stack "${stack}", defaulting to "utils"`);
      packageName = 'utils';
    }

    const payload = {
      stack,
      level,
      package: packageName,
      message: message.length > 48 ? message.substring(0, 45) + '...' : message,
      timestamp: new Date().toISOString(),
    };

    // always write locally for observability
    localLog(level, `[${stack}][${packageName}] ${message}`);

    // if we don't have a token yet (happens during startup), skip the API call
    const token = getToken();
    if (!token) return;

    // send to the evaluation service
    await axios.post(
      `${config.evaluationService.baseUrl}/evaluation-service/logs`,
      payload,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        timeout: 5000,
      }
    );
  } catch (err) {
    // never let a logging failure crash the app
    const apiError = err.response?.data ? JSON.stringify(err.response.data) : err.message;
    localLog('error', `Log dispatch failed: ${apiError}`);
  }
}

// simple stderr writer for when the remote API isn't available
function localLog(level, msg) {
  const ts = new Date().toISOString();
  const icon = (level === 'error' || level === 'fatal') ? '❌' 
    : level === 'warn' ? '⚠️' : 'ℹ️';
  process.stderr.write(`${icon} [${ts}] [${level.toUpperCase()}] ${msg}\n`);
}

module.exports = { Log, setLoggerToken };
