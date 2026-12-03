const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const scoreModel = require('../models/scoreModel');

const router = express.Router();

router.use(requireAuth);

router.get('/', (req, res) => {
  const summary = scoreModel.getSummary(req.user.id);

  res.json({
    mine: summary.total,
    best: summary.best,
    leaderboard: scoreModel.getLeaderboard(10),
  });
});

router.get('/me', (req, res) => {
  const summary = scoreModel.getSummary(req.user.id);

  res.json({
    total: summary.total,
    best: summary.best,
  });
});

router.get('/leaderboard', (req, res) => {
  res.json({ leaderboard: scoreModel.getLeaderboard(10) });
});

module.exports = router;
