/*
 * Notification Service
 * 
 * Handles all the data access for notifications:
 *   - CRUD operations via MongoDB
 *   - Redis caching with automatic invalidation
 *   - Cursor-based pagination (way better than offset for large datasets)
 */

const { Notification } = require('../models/notification');
const { getRedisClient } = require('../config/redis');
const config = require('../config/env');
const { Log } = require('../../../logging_middleware/logger');

// builds a cache key like "notifications:STU001:read:false:type:deadline"
function buildCacheKey(studentId, filters = {}) {
  const parts = [`notifications:${studentId}`];
  if (filters.isRead !== undefined) parts.push(`read:${filters.isRead}`);
  if (filters.type) parts.push(`type:${filters.type}`);
  return parts.join(':');
}

// wipe all cached data for a student — called after any write operation
async function invalidateCache(studentId) {
  try {
    const redis = getRedisClient();
    const pattern = `notifications:${studentId}*`;
    let scanCursor = '0';
    let keysDeleted = 0;

    // use SCAN instead of KEYS to avoid blocking Redis on large datasets
    do {
      const [nextCursor, matchedKeys] = await redis.scan(scanCursor, 'MATCH', pattern, 'COUNT', 100);
      scanCursor = nextCursor;
      if (matchedKeys.length > 0) {
        await redis.del(...matchedKeys);
        keysDeleted += matchedKeys.length;
      }
    } while (scanCursor !== '0');

    if (keysDeleted > 0) {
      Log('backend', 'debug', 'cache', `invalidateCache: cleared ${keysDeleted} keys for student ${studentId}`);
    }
  } catch (err) {
    // cache failures shouldn't break the app — just log and move on
    Log('backend', 'warn', 'cache', `invalidateCache: failed for student ${studentId} — ${err.message}`);
  }
}

/**
 * getNotifications
 * 
 * Fetches paginated notifications for a student.
 * Uses cursor-based pagination — each page uses the last document's _id
 * as the cursor for the next page. This avoids the performance cliff
 * that offset-based pagination hits at high page numbers.
 */
async function getNotifications({ studentId, isRead, type, cursor, limit }) {
  const pageSize = Math.min(limit || config.pagination.defaultPageSize, config.pagination.maxPageSize);
  Log('backend', 'info', 'controller', `getNotifications: student=${studentId}, cursor=${cursor || 'start'}, limit=${pageSize}`);

  try {
    // try cache first (only for the initial page, not paginated requests)
    if (!cursor) {
      try {
        const redis = getRedisClient();
        const key = buildCacheKey(studentId, { isRead, type });
        const cached = await redis.get(key);
        if (cached) {
          Log('backend', 'debug', 'cache', `getNotifications: cache HIT for ${key}`);
          return JSON.parse(cached);
        }
        Log('backend', 'debug', 'cache', `getNotifications: cache MISS for ${key}`);
      } catch (cacheErr) {
        Log('backend', 'warn', 'cache', `getNotifications: cache read error — ${cacheErr.message}`);
      }
    }

    // build the MongoDB query
    const query = { studentId };
    if (isRead !== undefined) query.isRead = isRead;
    if (type) query.type = type;
    if (cursor) query._id = { $lt: cursor }; // cursor-based: get documents older than cursor

    // This query is optimized by our composite index (studentId, isRead, createdAt)
    // MongoDB can seek directly to the right partition and traverse in sorted order
    // without needing an in-memory sort — huge performance win on large collections
    const rawResults = await Notification.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(pageSize + 1) // fetch one extra to know if there's a next page
      .lean()
      .exec();

    // figure out pagination
    const hasMore = rawResults.length > pageSize;
    const pageItems = hasMore ? rawResults.slice(0, pageSize) : rawResults;
    const nextCursor = hasMore ? pageItems[pageItems.length - 1]._id.toString() : null;

    const response = {
      notifications: pageItems,
      nextCursor,
      hasMore,
      count: pageItems.length,
    };

    // cache the first page for future requests
    if (!cursor) {
      try {
        const redis = getRedisClient();
        const key = buildCacheKey(studentId, { isRead, type });
        await redis.setex(key, config.cache.ttlSeconds, JSON.stringify(response));
        Log('backend', 'debug', 'cache', `getNotifications: cached at ${key}, TTL=${config.cache.ttlSeconds}s`);
      } catch (cacheErr) {
        Log('backend', 'warn', 'cache', `getNotifications: cache write error — ${cacheErr.message}`);
      }
    }

    Log('backend', 'info', 'controller', `getNotifications: returning ${pageItems.length} notifications`);
    return response;
  } catch (err) {
    Log('backend', 'error', 'controller', `getNotifications: query failed — ${err.message}`);
    throw err;
  }
}

// creates a single notification and invalidates the student's cache
async function createNotification(data) {
  Log('backend', 'info', 'controller', `createNotification: student=${data.studentId}, type=${data.type}`);

  try {
    const doc = new Notification({
      studentId: data.studentId,
      type: data.type,
      message: data.message,
      metadata: data.metadata || {},
    });

    const saved = await doc.save();
    await invalidateCache(data.studentId);

    Log('backend', 'info', 'controller', `createNotification: saved id=${saved._id}`);
    return saved.toObject();
  } catch (err) {
    Log('backend', 'error', 'controller', `createNotification: save failed — ${err.message}`);
    throw err;
  }
}

// marks a notification as read and clears the student's cache
async function markAsRead(notificationId) {
  Log('backend', 'info', 'controller', `markAsRead: id=${notificationId}`);

  try {
    const updated = await Notification.findByIdAndUpdate(
      notificationId,
      { isRead: true },
      { new: true, lean: true }
    );

    if (!updated) {
      Log('backend', 'warn', 'controller', `markAsRead: notification ${notificationId} not found`);
      return null;
    }

    await invalidateCache(updated.studentId);
    Log('backend', 'info', 'controller', `markAsRead: ${notificationId} done`);
    return updated;
  } catch (err) {
    Log('backend', 'error', 'controller', `markAsRead: failed — ${err.message}`);
    throw err;
  }
}

/**
 * bulkInsertNotifications
 * 
 * Used by the queue worker. Inserts in chunks so we don't blow up memory
 * on huge batches. Uses ordered:false so one bad document doesn't kill the whole batch.
 */
async function bulkInsertNotifications(notificationList) {
  const chunkSize = config.queue.bulkInsertChunkSize;
  let totalInserted = 0;
  let totalFailed = 0;
  const affectedStudents = new Set();

  Log('backend', 'info', 'controller', `bulkInsert: inserting ${notificationList.length} notifications in chunks of ${chunkSize}`);

  for (let i = 0; i < notificationList.length; i += chunkSize) {
    const chunk = notificationList.slice(i, i + chunkSize);
    const chunkNum = Math.floor(i / chunkSize) + 1;

    try {
      const inserted = await Notification.insertMany(chunk, { ordered: false });
      totalInserted += inserted.length;
      inserted.forEach(n => affectedStudents.add(n.studentId));
      Log('backend', 'debug', 'controller', `bulkInsert: chunk ${chunkNum} — inserted ${inserted.length}`);
    } catch (err) {
      // with ordered:false, some docs might have succeeded even if others failed
      if (err.insertedDocs) {
        totalInserted += err.insertedDocs.length;
        err.insertedDocs.forEach(n => affectedStudents.add(n.studentId));
      }
      totalFailed += chunk.length - (err.insertedDocs?.length || 0);
      Log('backend', 'error', 'controller', `bulkInsert: chunk ${chunkNum} partial failure — ${err.message}`);
    }
  }

  // clear cache for everyone who got new notifications
  for (const sid of affectedStudents) {
    await invalidateCache(sid);
  }

  Log('backend', 'info', 'controller', `bulkInsert: done — inserted=${totalInserted}, failed=${totalFailed}`);
  return { inserted: totalInserted, failed: totalFailed };
}

module.exports = {
  getNotifications,
  createNotification,
  markAsRead,
  bulkInsertNotifications,
};
