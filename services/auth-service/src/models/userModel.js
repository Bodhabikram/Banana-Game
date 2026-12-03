const db = require('../db/database');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )
`);

const MIN_EMAIL_LENGTH = 5;
const MAX_EMAIL_LENGTH = 254;

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function isValidEmail(email) {
  if (typeof email !== 'string') return false;

  const normalized = normalizeEmail(email);
  if (normalized.length < MIN_EMAIL_LENGTH || normalized.length > MAX_EMAIL_LENGTH) {
    return false;
  }

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

function createUser(username, email, passwordHash) {
  const now = Math.floor(Date.now() / 1000);

  return db
    .prepare(
      'INSERT INTO users (username, email, password_hash, created_at) VALUES (?, ?, ?, ?)'
    )
    .run(username, normalizeEmail(email), passwordHash, now);
}

function findByUsername(username) {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
}

function findByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(normalizeEmail(email));
}

function findById(id) {
  return db
    .prepare('SELECT id, username, email, created_at FROM users WHERE id = ?')
    .get(id);
}

module.exports = {
  createUser,
  findByUsername,
  findByEmail,
  findById,
  isValidEmail,
  normalizeEmail,
};
