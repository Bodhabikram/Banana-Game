const db = require('../db/database');
require('./userModel');

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    jti TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER,
    ip TEXT,
    user_agent TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
`);

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function createSession({ userId, jti, expiresAt, ip, userAgent }) {
  return db
    .prepare(`
      INSERT INTO sessions (user_id, jti, created_at, expires_at, ip, user_agent)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(userId, jti, nowSeconds(), expiresAt, ip || null, userAgent || null);
}

function findActive(jti, userId) {
  return db
    .prepare(`
      SELECT id, user_id, jti, created_at, expires_at, ip, user_agent
      FROM sessions
      WHERE jti = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ?
    `)
    .get(jti, userId, nowSeconds());
}

function revoke(jti, userId) {
  return db
    .prepare(`
      UPDATE sessions
      SET revoked_at = ?
      WHERE jti = ? AND user_id = ? AND revoked_at IS NULL
    `)
    .run(nowSeconds(), jti, userId);
}

function revokeAll(userId) {
  return db
    .prepare(`
      UPDATE sessions
      SET revoked_at = ?
      WHERE user_id = ? AND revoked_at IS NULL
    `)
    .run(nowSeconds(), userId);
}

function listActive(userId) {
  return db
    .prepare(`
      SELECT jti, created_at, expires_at, ip, user_agent
      FROM sessions
      WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
      ORDER BY created_at DESC
    `)
    .all(userId, nowSeconds());
}

function deleteExpired() {
  return db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowSeconds());
}

setInterval(deleteExpired, 60 * 60 * 1000).unref();

module.exports = {
  createSession,
  findActive,
  revoke,
  revokeAll,
  listActive,
  deleteExpired,
};
