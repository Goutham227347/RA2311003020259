/*
 * Priority Inbox Service (Stage 6)
 * 
 * Fetches notifications from the evaluation service API and ranks them
 * by a computed priority score. Everything is done in-memory — we don't
 * touch the database at all for the ranking part.
 * 
 * The scoring formula:
 *   score = w1 * typeScore + w2 * recencyScore + w3 * userPreferenceScore
 * 
 * Where:
 *   - typeScore: based on how "important" the notification type is
 *     (deadline=5, academic=4, administrative=3, event=2, social=1)
 *   - recencyScore: exponential decay — newer = higher score
 *     Uses e^(-0.05 * ageInHours), so a 14-hour-old notification scores ~0.5
 *   - userPreferenceScore: user can pass their own weights per type
 */

const { apiClient } = require('../utils/apiClient');
const config = require('../config/env');
const { Log } = require('../../../logging_middleware/logger');

// type importance — deadline is most urgent, social is least
const TYPE_WEIGHTS = {
  deadline: 5,
  academic: 4,
  administrative: 3,
  event: 2,
  social: 1,
};

// fallback preferences if the user doesn't specify any
const DEFAULT_PREFERENCES = {
  deadline: 5,
  academic: 4,
  administrative: 3,
  event: 2,
  social: 1,
};

// recency scoring using exponential decay
// lambda = 0.05 means the half-life is about 14 hours
function calcRecencyScore(timestamp) {
  const ageMs = Date.now() - new Date(timestamp).getTime();
  const ageInHours = Math.max(ageMs / (1000 * 60 * 60), 0);
  return Math.exp(-0.05 * ageInHours);
}

// normalize type to 0-1 range (max is 5)
function calcTypeScore(type) {
  return (TYPE_WEIGHTS[type] || 1) / 5;
}

// normalize user preference to 0-1 range
function calcUserPrefScore(type, prefs) {
  const preferences = prefs || DEFAULT_PREFERENCES;
  const rawScore = preferences[type] || 1;
  const maxScore = Math.max(...Object.values(preferences), 1);
  return rawScore / maxScore;
}

// compute the weighted priority score for a single notification
function computePriorityScore(notification, userPrefs) {
  const w1 = config.priority.weightType;
  const w2 = config.priority.weightRecency;
  const w3 = config.priority.weightUserPref;

  const type = notification.type || 'social';
  const ts = notification.timestamp || notification.createdAt || new Date().toISOString();

  const tScore = calcTypeScore(type);
  const rScore = calcRecencyScore(ts);
  const pScore = calcUserPrefScore(type, userPrefs);

  // weighted sum of the three components
  const finalScore = w1 * tScore + w2 * rScore + w3 * pScore;
  return Math.round(finalScore * 10000) / 10000;
}

/**
 * getPriorityInbox
 * 
 * Fetches notifications from the evaluation service and returns the top N
 * sorted by priority score. No database queries involved in the ranking.
 */
async function getPriorityInbox({ studentId, topN = 10, userPreferences }) {
  Log('backend', 'info', 'domain', `getPriorityInbox: computing for student=${studentId}, topN=${topN}`);

  try {
    // pull notifications from the evaluation service
    const response = await apiClient.get('/evaluation-service/notifications', {
      params: { studentId },
    });

    let rawNotifications = response.data;

    // handle different response shapes from the API
    if (!Array.isArray(rawNotifications)) {
      rawNotifications = rawNotifications.notifications || rawNotifications.data || [];
    }

    Log('backend', 'info', 'domain', `getPriorityInbox: fetched ${rawNotifications.length} notifications`);

    if (rawNotifications.length === 0) {
      return { notifications: [], totalFetched: 0, topN };
    }

    // score each notification and attach the breakdown for transparency
    const scoredNotifications = rawNotifications.map(n => {
      const type = n.type || 'social';
      const ts = n.timestamp || n.createdAt || new Date();
      return {
        ...n,
        priorityScore: computePriorityScore(n, userPreferences),
        scoring: {
          typeScore: calcTypeScore(type),
          recencyScore: calcRecencyScore(ts),
          userPrefScore: calcUserPrefScore(type, userPreferences),
        },
      };
    });

    // sort descending by score — highest priority first
    scoredNotifications.sort((a, b) => b.priorityScore - a.priorityScore);

    // take only the top N
    const topResults = scoredNotifications.slice(0, topN);

    Log('backend', 'info', 'domain', `getPriorityInbox: returning top ${topResults.length} of ${rawNotifications.length}`);

    return {
      notifications: topResults,
      totalFetched: rawNotifications.length,
      topN,
      weights: {
        w1_type: config.priority.weightType,
        w2_recency: config.priority.weightRecency,
        w3_userPref: config.priority.weightUserPref,
      },
    };
  } catch (err) {
    Log('backend', 'error', 'domain', `getPriorityInbox: failed — ${err.message}`);
    throw err;
  }
}

module.exports = {
  computePriorityScore,
  calcRecencyScore,
  calcTypeScore,
  calcUserPrefScore,
  getPriorityInbox,
};
