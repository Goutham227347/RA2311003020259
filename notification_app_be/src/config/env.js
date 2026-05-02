// Environment Config
// Loads and parses all env vars into a single config object.
// No other module should ever read process.env directly.

const dotenv = require('dotenv');
dotenv.config();

const config = {
  port: parseInt(process.env.PORT, 10) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',

  evaluationService: {
    baseUrl: process.env.EVALUATION_SERVICE_BASE_URL || 'http://20.207.122.201',
    clientId: process.env.AUTH_CLIENT_ID || '',
    clientSecret: process.env.AUTH_CLIENT_SECRET || '',
    accessToken: process.env.AUTH_ACCESS_TOKEN || '',
  },

  // registration details — read from env so nothing is hardcoded
  registration: {
    email: process.env.REG_EMAIL || '',
    name: process.env.REG_NAME || '',
    mobileNo: process.env.REG_MOBILE_NO || '',
    githubUsername: process.env.REG_GITHUB_USERNAME || '',
    rollNo: process.env.REG_ROLL_NO || '',
    accessCode: process.env.REG_ACCESS_CODE || '',
  },

  mongodb: {
    uri: process.env.MONGODB_URI || 'mongodb://localhost:27017/campus_notifications',
    poolSize: parseInt(process.env.MONGODB_POOL_SIZE, 10) || 10,
  },

  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
  },

  cache: {
    ttlSeconds: parseInt(process.env.CACHE_TTL_SECONDS, 10) || 60,
  },

  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 900000, // 15 min
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10) || 100,
  },

  queue: {
    concurrency: parseInt(process.env.QUEUE_CONCURRENCY, 10) || 5,
    retryAttempts: parseInt(process.env.QUEUE_RETRY_ATTEMPTS, 10) || 3,
    retryDelayMs: parseInt(process.env.QUEUE_RETRY_DELAY_MS, 10) || 5000,
    bulkInsertChunkSize: parseInt(process.env.BULK_INSERT_CHUNK_SIZE, 10) || 100,
  },

  priority: {
    weightType: parseFloat(process.env.PRIORITY_WEIGHT_TYPE) || 0.5,
    weightRecency: parseFloat(process.env.PRIORITY_WEIGHT_RECENCY) || 0.3,
    weightUserPref: parseFloat(process.env.PRIORITY_WEIGHT_USER_PREF) || 0.2,
  },

  pagination: {
    defaultPageSize: parseInt(process.env.DEFAULT_PAGE_SIZE, 10) || 20,
    maxPageSize: parseInt(process.env.MAX_PAGE_SIZE, 10) || 100,
  },
};

module.exports = config;
