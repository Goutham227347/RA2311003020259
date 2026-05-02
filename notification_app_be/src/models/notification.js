/*
 * Notification Model (Mongoose)
 * 
 * Why MongoDB over PostgreSQL:
 *   - Flexible schema for the metadata field (notifications might carry different extra data)
 *   - Native support for nested documents  
 *   - Easy horizontal scaling with sharding if we need it later
 *   - Mongoose gives us nice schema validation at the app layer
 * 
 * The indexing strategy is critical for performance — see the composite index below.
 */

const mongoose = require('mongoose');

const VALID_TYPES = ['academic', 'event', 'deadline', 'social', 'administrative'];

const notificationSchema = new mongoose.Schema(
  {
    studentId: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    type: {
      type: String,
      required: true,
      enum: VALID_TYPES,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    priority: {
      type: Number,
      default: 0,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true, // auto createdAt + updatedAt
    versionKey: false,
  }
);

/*
 * COMPOSITE INDEX — this is the most important optimization in the whole service
 * 
 * The main query pattern is:
 *   db.notifications.find({ studentId: X, isRead: false }).sort({ createdAt: -1 })
 * 
 * Without this index, MongoDB would do a full collection scan + in-memory sort.
 * With it, MongoDB can:
 *   1. Jump straight to the right studentId partition (first key)
 *   2. Filter by isRead within that partition (second key)
 *   3. Return results already in createdAt order (third key) — no sort needed
 * 
 * Trade-off: this index adds some overhead on writes (inserts/updates need to
 * maintain the index), but reads are much more frequent in a notification system,
 * so the trade-off is well worth it.
 */
notificationSchema.index({ studentId: 1, isRead: 1, createdAt: -1 });

// secondary index for cursor-based pagination (fetching by _id ranges)
notificationSchema.index({ studentId: 1, _id: -1 });

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = { Notification, VALID_TYPES };
