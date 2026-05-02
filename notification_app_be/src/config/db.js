/*
 * MongoDB Connection
 * 
 * Sets up the mongoose connection with connection pooling.
 * Logs all lifecycle events (connect, disconnect, errors) via Log().
 */

const mongoose = require('mongoose');
const config = require('./env');
const { Log } = require('../../../logging_middleware/logger');

async function connectDatabase() {
  try {
    // hide credentials from the log output
    const safeUri = config.mongodb.uri.replace(/\/\/.*@/, '//<credentials>@');
    Log('backend', 'info', 'db', `connectDatabase: connecting to ${safeUri}`);

    await mongoose.connect(config.mongodb.uri, {
      maxPoolSize: config.mongodb.poolSize,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    });

    Log('backend', 'info', 'db', 'connectDatabase: connected successfully');

    // monitor connection health
    mongoose.connection.on('error', (err) => {
      Log('backend', 'error', 'db', `MongoDB error: ${err.message}`);
    });
    mongoose.connection.on('disconnected', () => {
      Log('backend', 'warn', 'db', 'MongoDB disconnected');
    });
    mongoose.connection.on('reconnected', () => {
      Log('backend', 'info', 'db', 'MongoDB reconnected');
    });

  } catch (err) {
    Log('backend', 'fatal', 'db', `connectDatabase: failed — ${err.message}`);
    throw err;
  }
}

async function disconnectDatabase() {
  try {
    await mongoose.disconnect();
    Log('backend', 'info', 'db', 'MongoDB connection closed');
  } catch (err) {
    Log('backend', 'error', 'db', `Error closing MongoDB: ${err.message}`);
  }
}

module.exports = { connectDatabase, disconnectDatabase };
