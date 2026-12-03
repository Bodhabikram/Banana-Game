const POINTS_PER_CORRECT_ANSWER = 10;
const FAST_BONUS_MS = 10000;
const FAST_BONUS_POINTS = 5;
const SPEED_BONUS_MS = 20000;
const SPEED_BONUS_POINTS = 2;
const STREAK_BONUS_PER_LEVEL = 2;
const MAX_STREAK_BONUS = 10;
const HINT_PENALTY = 3;

function calculateRoundScore({ elapsedMs, streak, hintUsed }) {
  let speedBonus = 0;

  if (elapsedMs <= FAST_BONUS_MS) {
    speedBonus = FAST_BONUS_POINTS;
  } else if (elapsedMs <= SPEED_BONUS_MS) {
    speedBonus = SPEED_BONUS_POINTS;
  }

  const streakBonus = Math.min(
    (streak - 1) * STREAK_BONUS_PER_LEVEL,
    MAX_STREAK_BONUS
  );

  let points = POINTS_PER_CORRECT_ANSWER + speedBonus + streakBonus;

  if (hintUsed) points -= HINT_PENALTY;
  if (points < 0) points = 0;

  return { points, speedBonus, streakBonus };
}

module.exports = {
  HINT_PENALTY,
  calculateRoundScore,
};
