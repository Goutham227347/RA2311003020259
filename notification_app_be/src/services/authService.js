/*
 * Auth Service
 * 
 * Handles the full auth flow with the evaluation service:
 *   1. Register → sends user details, gets back clientID + clientSecret
 *   2. Authenticate → trades clientID/clientSecret for an access_token
 * 
 * All credentials come from .env — nothing is hardcoded.
 * The token is propagated to both apiClient and logger after auth.
 */

const axios = require('axios');
const config = require('../config/env');
const { Log, setLoggerToken } = require('../../../logging_middleware/logger');
const { setApiClientToken } = require('../utils/apiClient');

// in-memory credential store — seeded from env, updated after register/auth
let credentials = {
  clientId: config.evaluationService.clientId,
  clientSecret: config.evaluationService.clientSecret,
  accessToken: config.evaluationService.accessToken,
};

// simple retry helper — retries a function up to maxRetries times
async function withRetry(fn, label, maxRetries = 2) {
  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const isLastAttempt = attempt > maxRetries;

      if (isLastAttempt) {
        Log('backend', 'error', 'auth', `${label}: all ${maxRetries + 1} attempts failed — ${err.message}`);
        throw err;
      }

      // wait a bit before retrying (1s, then 2s)
      const delay = attempt * 1000;
      Log('backend', 'warn', 'auth', `${label}: attempt ${attempt} failed (${err.message}), retrying in ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

/**
 * register()
 * 
 * Sends user registration details to POST /evaluation-service/register
 * All details come from config.registration (sourced from .env)
 * Returns { clientId, clientSecret } on success
 */
async function register() {
  Log('backend', 'info', 'auth', 'register: starting client registration');

  // build the registration payload from env vars — nothing hardcoded
  const regDetails = config.registration;
  const registrationBody = {
    email: regDetails.email,
    name: regDetails.name,
    mobileNo: regDetails.mobileNo,
    githubUsername: regDetails.githubUsername,
    rollNo: regDetails.rollNo,
    accessCode: regDetails.accessCode,
  };

  // make sure we actually have the required fields
  if (!regDetails.email || !regDetails.rollNo || !regDetails.accessCode) {
    const errMsg = 'Missing registration details in .env (need REG_EMAIL, REG_ROLL_NO, REG_ACCESS_CODE at minimum)';
    Log('backend', 'error', 'auth', `register: ${errMsg}`);
    throw new Error(errMsg);
  }

  Log('backend', 'info', 'auth', `register: sending registration for ${regDetails.email}`);

  return withRetry(async () => {
    const response = await axios.post(
      `${config.evaluationService.baseUrl}/evaluation-service/register`,
      registrationBody,
      { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
    );

    const { clientID, clientSecret } = response.data;

    if (!clientID || !clientSecret) {
      throw new Error('Registration response missing clientID or clientSecret');
    }

    credentials.clientId = clientID;
    credentials.clientSecret = clientSecret;

    // don't log the secret itself — just confirm we got it
    Log('backend', 'info', 'auth', `register: success — clientID=${clientID}`);
    return { clientId: clientID, clientSecret };

  }, 'register', 2);
}

/**
 * authenticate()
 * 
 * Sends clientID + clientSecret to POST /evaluation-service/auth
 * Gets back an access_token and propagates it everywhere.
 */
async function authenticate() {
  Log('backend', 'info', 'auth', 'authenticate: requesting access token');

  // if we don't have credentials yet, need to register first
  if (!credentials.clientId || !credentials.clientSecret) {
    Log('backend', 'warn', 'auth', 'authenticate: no credentials found, registering first');
    await register();
  }

  return withRetry(async () => {
    // the auth endpoint needs registration details along with credentials
    const regDetails = config.registration;
    const response = await axios.post(
      `${config.evaluationService.baseUrl}/evaluation-service/auth`,
      {
        email: regDetails.email,
        name: regDetails.name,
        rollNo: regDetails.rollNo,
        accessCode: regDetails.accessCode,
        clientID: credentials.clientId,
        clientSecret: credentials.clientSecret,
      },
      { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
    );

    const token = response.data.access_token;
    if (!token) {
      throw new Error('Auth response missing access_token');
    }

    credentials.accessToken = token;

    // push the new token to all modules that need it
    setApiClientToken(token);
    setLoggerToken(token);

    Log('backend', 'info', 'auth', 'authenticate: token obtained and propagated to all modules');
    return token;

  }, 'authenticate', 2);
}

function getToken() {
  return credentials.accessToken;
}

// returns a copy so nobody can accidentally mutate our state
function getCredentials() {
  return { ...credentials };
}

// called once at startup — uses env token if available, otherwise does full auth flow
async function initializeAuth() {
  try {
    if (credentials.accessToken) {
      setApiClientToken(credentials.accessToken);
      setLoggerToken(credentials.accessToken);
      Log('backend', 'info', 'auth', 'initializeAuth: using existing token from .env');
      return;
    }
    // no token in env — do the full register → authenticate flow
    await authenticate();
  } catch (err) {
    // don't crash on auth failure at startup — we'll retry when the first API call happens
    Log('backend', 'warn', 'auth', `initializeAuth: failed (${err.message}), will retry on first API call`);
  }
}

module.exports = { register, authenticate, getToken, getCredentials, initializeAuth };
