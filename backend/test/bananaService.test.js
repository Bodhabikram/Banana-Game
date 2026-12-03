process.env.INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || 'test-internal-key';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePuzzle, getCircuitStatus } = require('../services/game-service/src/services/bananaService');

test('a valid Banana API response is accepted', () => {
  const puzzle = validatePuzzle({ question: 'https://example.com/banana.png', solution: 7 });
  assert.deepEqual(puzzle, { image: 'https://example.com/banana.png', solution: 7 });
});

test('missing or invalid puzzle data is rejected', () => {
  assert.throws(() => validatePuzzle(null), /no puzzle image/);
  assert.throws(() => validatePuzzle({ question: '', solution: 7 }), /no puzzle image/);
  assert.throws(() => validatePuzzle({ question: 'https://example.com/b.png', solution: -1 }), /invalid solution/);
  assert.throws(() => validatePuzzle({ question: 'https://example.com/b.png', solution: 10 }), /invalid solution/);
  assert.throws(() => validatePuzzle({ question: 'not-a-url', solution: 3 }), /invalid image URL/);
  assert.throws(() => validatePuzzle({ question: 'ftp://example.com/b.png', solution: 3 }), /unsupported image URL/);
});

test('circuit breaker status is exposed for health checks', () => {
  const status = getCircuitStatus();
  assert.equal(status.open, false);
  assert.equal(status.failures, 0);
  assert.equal(status.retryAfterMs, 0);
});
