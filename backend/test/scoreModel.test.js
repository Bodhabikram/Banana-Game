process.env.INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || 'test-internal-key';

const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { test, after } = require('node:test');
const assert = require('node:assert/strict');

const dbPath = path.join(os.tmpdir(), `banana-score-test-${process.pid}.db`);
process.env.SCORE_DB_PATH = dbPath;

const scoreModel = require('../services/score-service/src/models/scoreModel');
const db = require('../services/score-service/src/db/database');

after(() => {
  db.close();
  for (const file of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
    fs.rmSync(file, { force: true });
  }
});

const event = (eventType, eventId, extra = {}) => ({
  eventId,
  eventType,
  occurredAt: new Date().toISOString(),
  userId: 101,
  username: 'tester',
  ...extra,
});

test('round events update the running total and best score', () => {
  scoreModel.applyEvent(event('GameStarted', 'start-1'));
  const result = scoreModel.applyEvent(event('RoundScored', 'round-1', { points: 15, correct: true }));

  assert.equal(result.duplicate, false);
  assert.equal(result.summary.total, 15);
  assert.equal(result.summary.best, 15);
  assert.equal(scoreModel.getLeaderboard(10)[0].username, 'tester');
});

test('duplicate event ids are ignored', () => {
  const before = scoreModel.getSummary(101);
  const result = scoreModel.applyEvent(event('RoundScored', 'round-1', { points: 15, correct: true }));

  assert.equal(result.duplicate, true);
  assert.equal(scoreModel.getSummary(101).total, before.total);
});

test('game over and a new game preserve best but reset total', () => {
  scoreModel.applyEvent(event('GameOver', 'over-1', { finalScore: 15 }));
  const started = scoreModel.applyEvent(event('GameStarted', 'start-2'));

  assert.equal(started.summary.total, 0);
  assert.equal(started.summary.best, 15);
});

test('failed events are recorded for dead-letter handling', () => {
  const before = scoreModel.getFailedCount();
  const badEvent = event('Unsupported', 'bad-1');

  assert.throws(() => scoreModel.applyEvent(badEvent), /Unsupported event/);
  scoreModel.recordFailedEvent(badEvent, 'banana/events/unsupported', 3, new Error('Unsupported event'));
  assert.equal(scoreModel.getFailedCount(), before + 1);
});
