const db = require('../db/database');
const config = require('../config');

const MAX_LIVES = 3;

db.exec(`
  CREATE TABLE IF NOT EXISTS game_sessions (
    user_id INTEGER PRIMARY KEY,
    lives INTEGER NOT NULL,
    max_lives INTEGER NOT NULL,
    status TEXT NOT NULL,
    streak INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS puzzles (
    round_id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL UNIQUE,
    image TEXT NOT NULL,
    solution INTEGER NOT NULL,
    started_at INTEGER NOT NULL,
    hint_used INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS rounds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    round_id TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    guess INTEGER,
    solution INTEGER NOT NULL,
    correct INTEGER NOT NULL,
    points INTEGER NOT NULL,
    speed_bonus INTEGER NOT NULL,
    streak_bonus INTEGER NOT NULL,
    hinted INTEGER NOT NULL,
    elapsed_ms INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_rounds_user_id ON rounds(user_id);
  CREATE INDEX IF NOT EXISTS idx_puzzles_started_at ON puzzles(started_at);
`);

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function mapSession(row) {
  if (!row) return null;

  return {
    userId: row.user_id,
    lives: row.lives,
    maxLives: row.max_lives,
    status: row.status,
    streak: row.streak,
    updatedAt: row.updated_at,
  };
}

function mapPuzzle(row) {
  if (!row) return null;

  return {
    roundId: row.round_id,
    userId: row.user_id,
    image: row.image,
    solution: row.solution,
    startedAt: row.started_at,
    hintUsed: Boolean(row.hint_used),
  };
}

function getSession(userId) {
  return mapSession(db.prepare('SELECT * FROM game_sessions WHERE user_id = ?').get(userId));
}

function startSession(userId, lives = MAX_LIVES) {
  db.prepare(`
    INSERT INTO game_sessions (user_id, lives, max_lives, status, streak, updated_at)
    VALUES (?, ?, ?, 'active', 0, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      lives = excluded.lives,
      max_lives = excluded.max_lives,
      status = excluded.status,
      streak = excluded.streak,
      updated_at = excluded.updated_at
  `).run(userId, lives, lives, nowSeconds());

  return getSession(userId);
}

function clearUserState(userId) {
  const transaction = db.transaction(() => {
    db.prepare('DELETE FROM puzzles WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM game_sessions WHERE user_id = ?').run(userId);
  });

  transaction();
}

function getPuzzle(userId) {
  const puzzle = mapPuzzle(
    db.prepare('SELECT * FROM puzzles WHERE user_id = ?').get(userId)
  );

  if (!puzzle) return null;

  if (Date.now() - puzzle.startedAt * 1000 > config.puzzleTtlMs) {
    db.prepare('DELETE FROM puzzles WHERE user_id = ?').run(userId);
    return null;
  }

  return puzzle;
}

function savePuzzle({ roundId, userId, image, solution, startedAt }) {
  const transaction = db.transaction(() => {
    db.prepare('DELETE FROM puzzles WHERE user_id = ?').run(userId);
    db.prepare(`
      INSERT INTO puzzles (round_id, user_id, image, solution, started_at, hint_used)
      VALUES (?, ?, ?, ?, ?, 0)
    `).run(roundId, userId, image, solution, startedAt);
  });

  transaction();
}

function markHintUsed(userId) {
  return db.prepare('UPDATE puzzles SET hint_used = 1 WHERE user_id = ?').run(userId);
}

function deletePuzzle(userId) {
  return db.prepare('DELETE FROM puzzles WHERE user_id = ?').run(userId);
}

function completeRound({
  roundId,
  userId,
  guess,
  solution,
  correct,
  points,
  speedBonus,
  streakBonus,
  hinted,
  elapsedMs,
  streak,
  lives,
  status,
}) {
  const transaction = db.transaction(() => {
    db.prepare('DELETE FROM puzzles WHERE user_id = ?').run(userId);
    db.prepare(`
      UPDATE game_sessions
      SET lives = ?, status = ?, streak = ?, updated_at = ?
      WHERE user_id = ?
    `).run(lives, status, streak, nowSeconds(), userId);
    db.prepare(`
      INSERT INTO rounds (
        round_id, user_id, guess, solution, correct, points,
        speed_bonus, streak_bonus, hinted, elapsed_ms, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      roundId,
      userId,
      guess,
      solution,
      correct ? 1 : 0,
      points,
      speedBonus,
      streakBonus,
      hinted ? 1 : 0,
      elapsedMs,
      nowSeconds()
    );
  });

  transaction();
  return getSession(userId);
}

function deleteExpiredPuzzles() {
  return db
    .prepare('DELETE FROM puzzles WHERE started_at < ?')
    .run(Math.floor((Date.now() - config.puzzleTtlMs) / 1000));
}

setInterval(deleteExpiredPuzzles, 60 * 1000).unref();

module.exports = {
  MAX_LIVES,
  getSession,
  startSession,
  clearUserState,
  getPuzzle,
  savePuzzle,
  markHintUsed,
  deletePuzzle,
  completeRound,
  deleteExpiredPuzzles,
};
