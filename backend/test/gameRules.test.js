const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateRoundScore, HINT_PENALTY } = require('../services/game-service/src/services/gameRules');

test('fast correct answer earns the speed bonus', () => {
  const result = calculateRoundScore({ elapsedMs: 5000, streak: 1, hintUsed: false });
  assert.equal(result.speedBonus, 5);
  assert.equal(result.streakBonus, 0);
  assert.equal(result.points, 15);
});

test('slower answers get a smaller or no speed bonus', () => {
  assert.equal(calculateRoundScore({ elapsedMs: 15000, streak: 1, hintUsed: false }).points, 12);
  assert.equal(calculateRoundScore({ elapsedMs: 30000, streak: 1, hintUsed: false }).points, 10);
});

test('streak bonus is capped', () => {
  const result = calculateRoundScore({ elapsedMs: 5000, streak: 8, hintUsed: false });
  assert.equal(result.streakBonus, 10);
  assert.equal(result.points, 25);
});

test('hint penalty applies once and never makes points negative', () => {
  const result = calculateRoundScore({ elapsedMs: 5000, streak: 1, hintUsed: true });
  assert.equal(HINT_PENALTY, 3);
  assert.equal(result.points, 12);

  const slowHint = calculateRoundScore({ elapsedMs: 30000, streak: 1, hintUsed: true });
  assert.equal(slowHint.points, 7);
});
