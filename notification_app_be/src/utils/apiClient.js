/*
 * API Client
 * 
 * Shared axios instance for all evaluation-service API calls.
 * Has a few things built in:
 *   - Bearer token is auto-attached to every request
 *   - Retry logic: 3 attempts with exponential backoff on 5xx / network errors
 *   - 401 handling: if we get a 401, we try to re-authenticate and replay the request
 */

const axios = require('axios');
const axiosRetry = require('axios-retry').default;
const config = require('../config/env');
const { Log } = require('../../../logging_middleware/logger');

const apiClient = axios.create({
  baseURL: config.evaluationService.baseUrl,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

// retry logic for API failures — 3 attempts, exponential backoff
axiosRetry(apiClient, {
  retries: 3,
  retryDelay: (retryCount) => {
    const delay = axiosRetry.exponentialDelay(retryCount);
    Log('backend', 'warn', 'utils', `apiClient: retry #${retryCount}, waiting ${delay}ms`);
    return delay;
  },
  retryCondition: (error) => {
    // only retry on network errors and server errors, not on 4xx client errors
    return axiosRetry.isNetworkOrIdempotentRequestError(error)
      || (error.response && error.response.status >= 500);
  },
});

// the token gets set by authService after login
let activeToken = '';

function setApiClientToken(token) {
  activeToken = token;
}

function getApiClientToken() {
  return activeToken;
}

// request interceptor — attach the bearer token to every outgoing request
apiClient.interceptors.request.use(
  (reqConfig) => {
    const token = activeToken || config.evaluationService.accessToken;
    if (token) {
      reqConfig.headers.Authorization = `Bearer ${token}`;
    }
    Log('backend', 'debug', 'utils', `→ ${reqConfig.method.toUpperCase()} ${reqConfig.url}`);
    return reqConfig;
  },
  (err) => {
    Log('backend', 'error', 'utils', `Request setup error: ${err.message}`);
    return Promise.reject(err);
  }
);

// response interceptor — handles 401 by re-authenticating and retrying
apiClient.interceptors.response.use(
  (response) => {
    Log('backend', 'debug', 'utils', `← ${response.status} ${response.config.url}`);
    return response;
  },
  async (error) => {
    const failedRequest = error.config;

    // if we got a 401 and haven't already retried auth for this request
    if (error.response && error.response.status === 401 && !failedRequest._authRetried) {
      failedRequest._authRetried = true;
      Log('backend', 'warn', 'utils', 'Got 401 — trying to re-authenticate');

      try {
        // dynamic require to break circular dependency (apiClient ↔ authService)
        const authService = require('../services/authService');
        await authService.authenticate();
        failedRequest.headers.Authorization = `Bearer ${activeToken}`;
        return apiClient(failedRequest);
      } catch (authErr) {
        Log('backend', 'error', 'utils', `Re-auth failed: ${authErr.message}`);
        return Promise.reject(authErr);
      }
    }

    const status = error.response ? error.response.status : 'NETWORK_ERROR';
    Log('backend', 'error', 'utils', `← ${status} ${error.config?.url || '?'}: ${error.message}`);
    return Promise.reject(error);
  }
);

module.exports = { apiClient, setApiClientToken, getApiClientToken };
