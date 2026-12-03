const mqtt = require('mqtt');
const config = require('../config');
const scoreModel = require('../models/scoreModel');

let client = null;
let connected = false;
let subscribed = false;
let lastError = null;

function log(message, extra = {}) {
  console.log(
    JSON.stringify({
      service: config.serviceName,
      message,
      ...extra,
    })
  );
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function handleMessage(topic, payload) {
  const startedAt = Date.now();
  let event;

  try {
    event = JSON.parse(payload.toString());
  } catch (err) {
    log('Invalid event JSON', { topic, error: err.message });
    return;
  }

  if (!event || typeof event.eventId !== 'string' || !event.eventId) {
    log('Invalid event envelope', { topic, error: 'eventId is required' });
    return;
  }

  for (let attempt = 1; attempt <= config.eventMaxAttempts; attempt += 1) {
    try {
      const result = scoreModel.applyEvent(event);

      log('Event processed', {
        topic,
        eventId: event.eventId,
        eventType: event.eventType,
        userId: event.userId,
        duplicate: result.duplicate,
        attempt,
        durationMs: Date.now() - startedAt,
      });
      return;
    } catch (err) {
      if (attempt < config.eventMaxAttempts) {
        await delay(config.eventRetryDelayMs * attempt);
        continue;
      }

      scoreModel.recordFailedEvent(event, topic, attempt, err);

      log('Event moved to dead letter', {
        topic,
        eventId: event.eventId,
        eventType: event.eventType,
        attempts: attempt,
        error: err.message,
        durationMs: Date.now() - startedAt,
      });
    }
  }
}

function start() {
  if (client) return;

  client = mqtt.connect(config.mqttUrl, {
    clientId: config.mqttClientId,
    clean: true,
    reconnectPeriod: 1000,
    connectTimeout: 5000,
  });

  client.on('connect', () => {
    connected = true;
    subscribed = false;
    lastError = null;

    client.subscribe(config.eventsTopic, { qos: 1 }, (err) => {
      if (err) {
        lastError = err.message;
        log('Event subscription failed', { error: err.message });
        return;
      }

      subscribed = true;
      log('Event consumer subscribed', { topic: config.eventsTopic });
    });
  });

  client.on('close', () => {
    connected = false;
    subscribed = false;
  });

  client.on('error', (err) => {
    lastError = err.message;
    log('Event consumer error', { error: err.message });
  });

  client.on('message', (topic, payload) => {
    handleMessage(topic, payload).catch((err) => {
      log('Unhandled event consumer error', { topic, error: err.message });
    });
  });
}

function getStatus() {
  return {
    connected,
    subscribed,
    topic: config.eventsTopic,
    lastError,
    failedEvents: scoreModel.getFailedCount(),
  };
}

function stop() {
  if (!client) return;

  client.end(true);
  client = null;
  connected = false;
  subscribed = false;
}

module.exports = { start, stop, getStatus };
