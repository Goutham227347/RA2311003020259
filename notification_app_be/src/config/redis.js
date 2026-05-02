/*
 * Redis Connection
 * 
 * Singleton Redis client using ioredis.
 * We use Redis for two things: caching notification queries and 
 * backing the Bull job queue.
 */

const Redis = require('ioredis');
const config = require('./env');
const { Log } = require('../../../logging_middleware/logger');

let client = null;

function getRedisClient() {
  if (client) return client;

  const opts = {
    host: config.redis.host,
    port: config.redis.port,
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    retryStrategy(times) {
      // exponential backoff capped at 30 seconds
      const delay = Math.min(times * 500, 30000);
      Log('backend', 'warn', 'cache', `Redis reconnect attempt #${times}, next in ${delay}ms`);
      return delay;
    },
  };

  if (config.redis.password) opts.password = config.redis.password;
  if (config.redis.host && config.redis.host.includes('upstash.io')) opts.tls = {};
  client = new Redis(opts);

  client.on('connect', () => Log('backend', 'info', 'cache', 'Redis connected'));
  client.on('ready', () => Log('backend', 'info', 'cache', 'Redis ready'));
  client.on('error', (err) => Log('backend', 'error', 'cache', `Redis error: ${err.message}`));
  client.on('close', () => Log('backend', 'warn', 'cache', 'Redis connection closed'));

  return client;
}

async function disconnectRedis() {
  if (!client) return;
  try {
    await client.quit();
    Log('backend', 'info', 'cache', 'Redis disconnected cleanly');
    client = null;
  } catch (err) {
    Log('backend', 'error', 'cache', `Redis disconnect error: ${err.message}`);
  }
}

module.exports = { getRedisClient, disconnectRedis };
