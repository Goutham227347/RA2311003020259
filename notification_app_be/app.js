/*
 * Campus Hiring Backend — Main Entry Point
 * 
 * This is where everything comes together. The app:
 *   1. Connects to MongoDB and Redis
 *   2. Authenticates with the evaluation service  
 *   3. Starts the notification queue worker
 *   4. Serves the HTTP API
 * 
 * We use Log() everywhere — no console.log in the entire codebase.
 */

const express = require('express');
const cors = require('cors');
const config = require('./src/config/env');
const { Log } = require('../logging_middleware/logger');
const { connectDatabase, disconnectDatabase } = require('./src/config/db');
const { getRedisClient, disconnectRedis } = require('./src/config/redis');
const { initializeAuth } = require('./src/services/authService');
const { startNotificationWorker } = require('./src/workers/notificationWorker');
const { closeQueue } = require('./src/services/queueService');

// middleware
const { requestLogger } = require('./src/middleware/requestLogger');
const { rateLimiter } = require('./src/middleware/rateLimiter');
const { errorHandler } = require('./src/middleware/errorHandler');

// routes
const authRoutes = require('./src/routes/authRoutes');
const vehicleRoutes = require('./src/routes/vehicleRoutes');
const notificationRoutes = require('./src/routes/notificationRoutes');

const app = express();

// global middleware — order matters here
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(requestLogger);
app.use(rateLimiter);

// simple health check — no auth needed
app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: config.nodeEnv,
  });
});

// mount route modules
app.use('/api/auth', authRoutes);
app.use('/api/vehicle', vehicleRoutes);
app.use('/api/notifications', notificationRoutes);

// catch-all for routes that don't exist
app.use((req, res) => {
  Log('backend', 'warn', 'middleware', `404: ${req.method} ${req.originalUrl} doesn't exist`);
  res.status(404).json({
    success: false,
    error: 'Not Found',
    message: `Route ${req.method} ${req.originalUrl} does not exist`,
  });
});

// global error handler — has to be registered last
app.use(errorHandler);

// startup sequence — connects to everything and starts listening
async function startServer() {
  try {
    Log('backend', 'info', 'config', 'Starting Campus Hiring Backend...');
    Log('backend', 'info', 'config', `Environment: ${config.nodeEnv}`);

    // step 1: database
    Log('backend', 'info', 'db', 'Connecting to MongoDB...');
    await connectDatabase();

    // step 2: cache
    Log('backend', 'info', 'cache', 'Connecting to Redis...');
    getRedisClient();

    // step 3: auth with evaluation service
    Log('backend', 'info', 'auth', 'Authenticating with evaluation service...');
    await initializeAuth();

    // step 4: background workers
    Log('backend', 'info', 'domain', 'Starting notification queue worker...');
    startNotificationWorker();

    // step 5: start listening
    app.listen(config.port, () => {
      Log('backend', 'info', 'config', `Server running at http://localhost:${config.port}`);
    });

  } catch (err) {
    Log('backend', 'fatal', 'config', `Startup failed: ${err.message}`);
    process.exit(1);
  }
}

// graceful shutdown — clean up connections before exiting
async function shutdown(signal) {
  Log('backend', 'info', 'config', `${signal} received, shutting down gracefully...`);
  try {
    await closeQueue();
    await disconnectRedis();
    await disconnectDatabase();
    Log('backend', 'info', 'config', 'Shutdown complete');
    process.exit(0);
  } catch (err) {
    Log('backend', 'error', 'config', `Error during shutdown: ${err.message}`);
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// catch anything we missed
process.on('unhandledRejection', (reason) => {
  Log('backend', 'fatal', 'config', `Unhandled rejection: ${reason}`);
});
process.on('uncaughtException', (err) => {
  Log('backend', 'fatal', 'config', `Uncaught exception: ${err.message}`);
  process.exit(1);
});

startServer();

module.exports = app;
