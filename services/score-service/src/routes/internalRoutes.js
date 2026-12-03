const express = require('express');
const requireInternalKey = require('../middleware/internalAuth');
const scoreModel = require('../models/scoreModel');

const router = express.Router();

router.use(requireInternalKey);

function parseUserId(value) {
  const userId = Number(value);
  return Number.isInteger(userId) && userId > 0 ? userId : null;
}

router.get('/scores/:userId', (req, res) => {
  const userId = parseUserId(req.params.userId);

  if (!userId) {
    return res.status(400).json({ error: 'Invalid user ID' });
  }

  const summary = scoreModel.getSummary(userId);

  return res.json({
    userId,
    username: summary.username,
    total: summary.total,
    best: summary.best,
  });
});

router.get('/scores/:userId/events/:eventId', (req, res) => {
  const userId = parseUserId(req.params.userId);

  if (!userId) {
    return res.status(400).json({ error: 'Invalid user ID' });
  }

  const summary = scoreModel.getSummary(userId);

  return res.json({
    processed: scoreModel.isEventProcessed(req.params.eventId),
    total: summary.total,
    best: summary.best,
  });
});

module.exports = router;
