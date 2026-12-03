process.env.INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || 'test-internal-key';

const test = require('node:test');
const assert = require('node:assert/strict');
const requireSameOrigin = require('../gateway/src/middleware/requireSameOrigin');

function request(method, { origin, referer } = {}) {
  return {
    method,
    protocol: 'http',
    get(name) {
      if (name === 'origin') return origin;
      if (name === 'referer') return referer;
      if (name === 'host') return 'localhost:3000';
      return undefined;
    },
  };
}

function response() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function call(req) {
  const res = response();
  let nextCalled = false;
  requireSameOrigin(req, res, () => { nextCalled = true; });
  return { res, nextCalled };
}

test('same-origin state-changing requests pass', () => {
  const { res, nextCalled } = call(request('POST', { origin: 'http://localhost:3000' }));
  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, null);
});

test('cross-origin and missing-origin POST requests are rejected', () => {
  const cross = call(request('POST', { origin: 'http://evil.example.com' }));
  assert.equal(cross.res.statusCode, 403);
  assert.equal(cross.nextCalled, false);

  const missing = call(request('POST'));
  assert.equal(missing.res.statusCode, 403);
  assert.equal(missing.nextCalled, false);
});

test('matching referer is accepted when no origin is present', () => {
  const { nextCalled } = call(request('POST', { referer: 'http://localhost:3000/game' }));
  assert.equal(nextCalled, true);
});

test('read-only requests do not require an origin header', () => {
  const { nextCalled } = call(request('GET'));
  assert.equal(nextCalled, true);
});
