const { randomUUID } = require('crypto');
const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const { fetchPuzzle } = require('../services/bananaService');
const scoreClient = require('../services/scoreClient');
const { calculateRoundScore, HINT_PENALTY } = require('../services/gameRules');
const gameModel = require('../models/gameModel');

const router = express.Router();

router.use(requireAuth);

function logUpstreamError(req, message, err) {
  console.error(
    JSON.stringify({
      service: 'game-service',
      message,
      requestId: req.id,
      error: err.message,
    })
  );
}

function scoreUnavailable(res) {
  return res.status(503).json({ error: 'Score service unavailable' });
}

function statePayload(session, puzzle, score) {
  return {
    status: session ? session.status : 'none',
    lives: session ? session.lives : 0,
    maxLives: session ? session.maxLives : gameModel.MAX_LIVES,
    score: score.total,
    best: score.best,
    streak: session ? session.streak : 0,
    hasPuzzle: Boolean(puzzle),
    elapsedMs: puzzle ? Math.max(0, Date.now() - puzzle.startedAt * 1000) : 0,
    hintUsed: puzzle ? puzzle.hintUsed : false,
  };
}

router.get('/state', async (req, res) => {
  const session = gameModel.getSession(req.user.id);
  const puzzle = gameModel.getPuzzle(req.user.id);

  try {
    const score = await scoreClient.getSummary(req.user.id, req.id);
    return res.json(statePayload(session, puzzle, score));
  } catch (err) {
    logUpstreamError(req, 'Could not load score summary', err);
    return scoreUnavailable(res);
  }
});

router.post('/new', async (req, res) => {
  let score;

  try {
    score = await scoreClient.startGame(
      req.user.id,
      req.user.username,
      req.id
    );
  } catch (err) {
    logUpstreamError(req, 'Could not publish game start event', err);
    return scoreUnavailable(res);
  }

  gameModel.clearUserState(req.user.id);
  const session = gameModel.startSession(req.user.id);

  return res.json({
    status: session.status,
    lives: session.lives,
    maxLives: session.maxLives,
    score: score.total,
    best: score.best,
    streak: session.streak,
  });
});

router.post('/resume', async (req, res) => {
  const session = gameModel.getSession(req.user.id);

  if (!session || session.status !== 'active') {
    return res.status(404).json({ error: 'No game to resume. Start a new game.' });
  }

  const puzzle = gameModel.getPuzzle(req.user.id);

  try {
    const score = await scoreClient.getSummary(req.user.id, req.id);

    return res.json({
      status: session.status,
      lives: session.lives,
      maxLives: session.maxLives,
      score: score.total,
      best: score.best,
      streak: session.streak,
      image: puzzle ? puzzle.image : null,
      elapsedMs: puzzle ? Math.max(0, Date.now() - puzzle.startedAt * 1000) : 0,
      hintUsed: puzzle ? puzzle.hintUsed : false,
    });
  } catch (err) {
    logUpstreamError(req, 'Could not load score summary', err);
    return scoreUnavailable(res);
  }
});

router.get('/puzzle', async (req, res) => {
  const session = gameModel.getSession(req.user.id);

  if (!session || session.status !== 'active') {
    return res.status(409).json({ error: 'No active game. Start or resume a game.' });
  }

  try {
    const puzzle = await fetchPuzzle();

    gameModel.savePuzzle({
      roundId: randomUUID(),
      userId: req.user.id,
      image: puzzle.image,
      solution: puzzle.solution,
      startedAt: Math.floor(Date.now() / 1000),
    });

    return res.json({ image: puzzle.image });
  } catch (err) {
    logUpstreamError(req, 'Could not load puzzle', err);
    return res.status(502).json({ error: 'Could not load a puzzle from the Banana API' });
  }
});

router.get('/hint', (req, res) => {
  const puzzle = gameModel.getPuzzle(req.user.id);

  if (!puzzle) {
    return res.status(400).json({ error: 'No active puzzle. Request a new one.' });
  }

  const hint = puzzle.solution % 2 === 0 ? 'even' : 'odd';
  const alreadyUsed = puzzle.hintUsed;

  if (!alreadyUsed) {
    gameModel.markHintUsed(req.user.id);
  }

  return res.json({ hint, penalty: alreadyUsed ? 0 : HINT_PENALTY, alreadyUsed });
});

router.post('/guess', async (req, res) => {
  const guess = Number(req.body.guess);

  if (!Number.isInteger(guess) || guess < 0 || guess > 9) {
    return res.status(400).json({ error: 'Guess must be a single digit (0-9)' });
  }

  const session = gameModel.getSession(req.user.id);

  if (!session || session.status !== 'active') {
    return res.status(400).json({ error: 'No active game. Start or resume a game.' });
  }

  const puzzle = gameModel.getPuzzle(req.user.id);

  if (!puzzle) {
    return res.status(400).json({ error: 'No active puzzle. Request a new one.' });
  }

  const elapsedMs = Math.max(0, Date.now() - puzzle.startedAt * 1000);
  const correct = guess === puzzle.solution;

  let streak = session.streak;
  let lives = session.lives;
  let status = session.status;
  let gameOver = false;
  let points = 0;
  let speedBonus = 0;
  let streakBonus = 0;

  if (correct) {
    streak += 1;

    const result = calculateRoundScore({
      elapsedMs,
      streak,
      hintUsed: puzzle.hintUsed,
    });

    points = result.points;
    speedBonus = result.speedBonus;
    streakBonus = result.streakBonus;
  } else {
    streak = 0;
    lives -= 1;

    if (lives <= 0) {
      lives = 0;
      status = 'over';
      gameOver = true;
    }
  }

  const updatedSession = gameModel.completeRound({
    roundId: puzzle.roundId,
    userId: req.user.id,
    guess,
    solution: puzzle.solution,
    correct,
    points,
    speedBonus,
    streakBonus,
    hinted: puzzle.hintUsed,
    elapsedMs,
    streak,
    lives,
    status,
  });

  let score;

  try {
    score = await scoreClient.recordRound({
      userId: req.user.id,
      username: req.user.username,
      roundId: puzzle.roundId,
      guess,
      correct,
      points,
      streak: updatedSession.streak,
      lives: updatedSession.lives,
      status: updatedSession.status,
      requestId: req.id,
    });

    if (gameOver) {
      score = await scoreClient.finishGame({
        userId: req.user.id,
        username: req.user.username,
        roundId: puzzle.roundId,
        finalScore: score.total,
        best: score.best,
        requestId: req.id,
      });
    }
  } catch (err) {
    logUpstreamError(req, 'Could not publish score event', err);
    return scoreUnavailable(res);
  }

  return res.json({
    correct,
    solution: puzzle.solution,
    total: score.total,
    best: score.best,
    points,
    streak,
    lives: updatedSession.lives,
    maxLives: updatedSession.maxLives,
    gameOver,
    status: updatedSession.status,
    speedBonus,
    streakBonus,
    hinted: puzzle.hintUsed,
    elapsedMs,
  });
});

module.exports = router;
