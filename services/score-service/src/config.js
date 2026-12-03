const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });
dotenv.config({ path: path.join(__dirname, '..', '..', '..', '.env'), quiet: true });

function trimTrailingSlash(value) {
  return String(value).replace(/\/+$/, '');
}

function resolvePath(value, fallbackName) {
  const fallback = path.join(__dirname, '..', 'data', fallbackName);
  if (!value) return fallback;
  return path.isAbsolute(value) ? value : path.resolve(__dirname, '..', value);
}

const config = {
  serviceName: 'score-service',
  port: Number(process.env.PORT) || 4003,
  nodeEnv: process.env.NODE_ENV || 'development',
  authServiceUrl: trimTrailingSlash(process.env.AUTH_SERVICE_URL || 'http://localhost:4001'),
  internalApiKey: process.env.INTERNAL_API_KEY,
  cookieName: process.env.COOKIE_NAME || 'token',
  authTimeoutMs: Number(process.env.AUTH_TIMEOUT_MS) || 5000,
  scoreDbPath: resolvePath(process.env.SCORE_DB_PATH, 'score.db'),
  mqttUrl: process.env.MQTT_URL || 'mqtt://localhost:1883',
  mqttClientId: process.env.MQTT_CLIENT_ID || `score-service-${process.pid}`,
  eventsTopic: process.env.EVENTS_TOPIC || 'banana/events/#',
  eventMaxAttempts: Number(process.env.EVENT_MAX_ATTEMPTS) || 3,
  eventRetryDelayMs: Number(process.env.EVENT_RETRY_DELAY_MS) || 250,
};

if (!config.internalApiKey) {
  throw new Error('INTERNAL_API_KEY is required for the score service.');
}

module.exports = config;
