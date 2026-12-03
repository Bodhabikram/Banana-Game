const db = require('../db/database');

db.exec(`
  CREATE TABLE IF NOT EXISTS user_scores (
    user_id INTEGER PRIMARY KEY,
    username TEXT,
    total INTEGER NOT NULL DEFAULT 0,
    best INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS processed_events (
    event_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    round_id TEXT,
    payload TEXT NOT NULL,
    received_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_processed_events_user_id
    ON processed_events(user_id);
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS failed_events (
    event_id TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    payload TEXT NOT NULL,
    attempts INTEGER NOT NULL,
    last_error TEXT NOT NULL,
    failed_at INTEGER NOT NULL
  );
`);

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function ensureUser(userId, username) {
  db.prepare(`
    INSERT INTO user_scores (user_id, username, total, best, updated_at)
    VALUES (?, ?, 0, 0, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      username = COALESCE(excluded.username, user_scores.username)
  `).run(userId, username || null, nowSeconds());
}

function getSummary(userId) {
  const row = db
    .prepare('SELECT * FROM user_scores WHERE user_id = ?')
    .get(userId);

  if (!row) {
    return {
      userId,
      username: null,
      total: 0,
      best: 0,
      updatedAt: null,
    };
  }

  return {
    userId: row.user_id,
    username: row.username,
    total: row.total,
    best: row.best,
    updatedAt: row.updated_at,
  };
}

function getLeaderboard(limit = 10) {
  return db.prepare(`
    SELECT username, best AS total
    FROM user_scores
    WHERE best > 0 AND username IS NOT NULL
    ORDER BY best DESC, username COLLATE NOCASE ASC
    LIMIT ?
  `).all(limit);
}

function isEventProcessed(eventId) {
  return Boolean(
    db.prepare('SELECT 1 FROM processed_events WHERE event_id = ?').get(eventId)
  );
}

function applyEvent(event) {
  if (!event || typeof event !== 'object') {
    throw new Error('Event payload must be an object');
  }

  const eventId = typeof event.eventId === 'string' ? event.eventId : '';
  const eventType = typeof event.eventType === 'string' ? event.eventType : '';
  const userId = Number(event.userId);
  const username = typeof event.username === 'string' ? event.username : null;

  if (!eventId) throw new Error('Event ID is required');
  if (!eventType) throw new Error('Event type is required');
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new Error('Event user ID must be a positive integer');
  }

  const apply = db.transaction(() => {
    if (isEventProcessed(eventId)) {
      return { duplicate: true, summary: getSummary(userId) };
    }

    ensureUser(userId, username);

    const summary = getSummary(userId);
    const now = nowSeconds();

    let total = summary.total;
    let best = summary.best;

    switch (eventType) {
      case 'GameStarted':
        total = 0;
        break;

      case 'RoundScored': {
        const points = Number(event.points);

        if (event.correct === true && Number.isInteger(points) && points > 0) {
          total += points;
          if (total > best) best = total;
        }
        break;
      }

      case 'GameOver':
        if (total > best) best = total;
        break;

      default:
        throw new Error(`Unsupported event type: ${eventType}`);
    }

    db.prepare(`
      UPDATE user_scores
      SET total = ?, best = ?, username = COALESCE(?, username), updated_at = ?
      WHERE user_id = ?
    `).run(total, best, username, now, userId);

    db.prepare(`
      INSERT INTO processed_events (
        event_id, event_type, user_id, round_id, payload, received_at
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      eventId,
      eventType,
      userId,
      typeof event.roundId === 'string' ? event.roundId : null,
      JSON.stringify(event),
      now
    );

    return { duplicate: false, summary: getSummary(userId) };
  });

  return apply();
}

function recordFailedEvent(event, topic, attempts, error) {
  db.prepare(`
    INSERT INTO failed_events (
      event_id, topic, payload, attempts, last_error, failed_at
    )
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(event_id) DO UPDATE SET
      attempts = excluded.attempts,
      last_error = excluded.last_error,
      failed_at = excluded.failed_at
  `).run(
    event.eventId,
    topic,
    JSON.stringify(event),
    attempts,
    error.message,
    nowSeconds()
  );
}

function getFailedCount() {
  return db.prepare('SELECT COUNT(*) AS count FROM failed_events').get().count;
}

module.exports = {
  applyEvent,
  getSummary,
  getLeaderboard,
  isEventProcessed,
  recordFailedEvent,
  getFailedCount,
};
