process.env.JWT_SECRET = 'test-jwt-secret';
process.env.INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || 'test-internal-key';

const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { test, after } = require('node:test');
const assert = require('node:assert/strict');

const dbPath = path.join(os.tmpdir(), `banana-auth-test-${process.pid}.db`);
process.env.AUTH_DB_PATH = dbPath;

const userModel = require('../services/auth-service/src/models/userModel');
const sessionModel = require('../services/auth-service/src/models/sessionModel');
const tokenService = require('../services/auth-service/src/services/tokenService');
const db = require('../services/auth-service/src/db/database');

after(() => {
  db.close();
  for (const file of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
    fs.rmSync(file, { force: true });
  }
});

test('issued token resolves to the user and an active session', () => {
  userModel.createUser('tester', 'tester@example.com', 'hash');
  const user = userModel.findByUsername('tester');

  const { token, jti } = tokenService.issueSession(user, { ip: '127.0.0.1' });
  const verified = tokenService.verifySessionToken(token);

  assert.equal(verified.user.id, user.id);
  assert.equal(verified.session.jti, jti);
  assert.equal(sessionModel.listActive(user.id).length, 1);
});

test('revoking a session invalidates its token', () => {
  const user = userModel.findByUsername('tester');
  const { token, jti } = tokenService.issueSession(user, { ip: '127.0.0.1' });

  sessionModel.revoke(jti, user.id);

  assert.throws(() => tokenService.verifySessionToken(token), /expired or revoked/);
});

test('tampered tokens are rejected', () => {
  assert.throws(() => tokenService.verifySessionToken('not.a.jwt'));
});
