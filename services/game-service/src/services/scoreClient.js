const { randomUUID } = require('crypto');
const config = require('../config');
const eventPublisher = require('./eventPublisher');

const topics = {
  GameStarted: `${config.eventTopicPrefix}/game-started`,
  RoundScored: `${config.eventTopicPrefix}/round-scored`,
  GameOver: `${config.eventTopicPrefix}/game-over`,
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(path, options, requestId) {
  let response;

  try {
    response = await fetch(`${config.scoreServiceUrl}${path}`, {
      ...options,
      headers: {
        'x-internal-key': config.internalApiKey,
        'x-request-id': requestId,
        'content-type': 'application/json',
      },
      signal: AbortSignal.timeout(config.scoreTimeoutMs),
    });
  } catch (err) {
    const error = new Error('Score service unavailable');
    error.status = 503;
    throw error;
  }

  if (!response.ok) {
    const error = new Error(`Score service returned status ${response.status}`);
    error.status = 503;
    throw error;
  }

  return response.json();
}

async function getSummary(userId, requestId) {
  return request(`/internal/v1/scores/${userId}`, { method: 'GET' }, requestId);
}

async function waitForEvent(userId, eventId, requestId) {
  const deadline = Date.now() + config.scoreConfirmTimeoutMs;

  while (Date.now() < deadline) {
    const result = await request(
      `/internal/v1/scores/${userId}/events/${eventId}`,
      { method: 'GET' },
      requestId
    );

    if (result.processed) {
      return { total: result.total, best: result.best, eventId };
    }

    await delay(config.scoreConfirmIntervalMs);
  }

  const error = new Error('Score event was not confirmed in time');
  error.status = 503;
  throw error;
}

async function publishAndConfirm(eventType, payload, requestId) {
  const event = {
    eventId: randomUUID(),
    eventType,
    occurredAt: new Date().toISOString(),
    requestId,
    ...payload,
  };

  await eventPublisher.publish(topics[eventType], event);
  return waitForEvent(event.userId, event.eventId, requestId);
}

async function startGame(userId, username, requestId) {
  return publishAndConfirm('GameStarted', { userId, username }, requestId);
}

async function recordRound({
  userId,
  username,
  roundId,
  guess,
  correct,
  points,
  streak,
  lives,
  status,
  requestId,
}) {
  return publishAndConfirm(
    'RoundScored',
    {
      userId,
      username,
      roundId,
      guess,
      correct,
      points,
      streak,
      lives,
      status,
    },
    requestId
  );
}

async function finishGame({
  userId,
  username,
  roundId,
  finalScore,
  best,
  requestId,
}) {
  return publishAndConfirm(
    'GameOver',
    {
      userId,
      username,
      roundId,
      finalScore,
      best,
    },
    requestId
  );
}

module.exports = {
  getSummary,
  startGame,
  recordRound,
  finishGame,
};
