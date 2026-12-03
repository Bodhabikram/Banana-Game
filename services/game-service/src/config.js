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
  serviceName: 'game-service',
  port: Number(process.env.PORT) || 4002,
  nodeEnv: process.env.NODE_ENV || 'development',
  authServiceUrl: trimTrailingSlash(process.env.AUTH_SERVICE_URL || 'http://localhost:4001'),
  internalApiKey: process.env.INTERNAL_API_KEY,
  cookieName: process.env.COOKIE_NAME || 'token',
  authTimeoutMs: Number(process.env.AUTH_TIMEOUT_MS) || 5000,
  gameDbPath: resolvePath(process.env.GAME_DB_PATH, 'game.db'),
  scoreServiceUrl: trimTrailingSlash(process.env.SCORE_SERVICE_URL || 'http://localhost:4003'),
  scoreTimeoutMs: Number(process.env.SCORE_TIMEOUT_MS) || 5000,
  scoreConfirmTimeoutMs: Number(process.env.SCORE_CONFIRM_TIMEOUT_MS) || 3000,
  scoreConfirmIntervalMs: Number(process.env.SCORE_CONFIRM_INTERVAL_MS) || 100,
  mqttUrl: process.env.MQTT_URL || 'mqtt://localhost:1883',
  mqttClientId: process.env.MQTT_CLIENT_ID || `game-service-${process.pid}`,
  mqttConnectTimeoutMs: Number(process.env.MQTT_CONNECT_TIMEOUT_MS) || 5000,
  eventTopicPrefix: process.env.EVENT_TOPIC_PREFIX || 'banana/events',
  bananaApiUrl:
    process.env.BANANA_API_URL || 'https://marcconrad.com/uob/banana/api.php',
  bananaTimeoutMs: Number(process.env.BANANA_TIMEOUT_MS) || 5000,
  bananaRetries: Number(process.env.BANANA_RETRIES) || 2,
  bananaBreakerThreshold: Number(process.env.BANANA_BREAKER_THRESHOLD) || 3,
  bananaBreakerCooldownMs: Number(process.env.BANANA_BREAKER_COOLDOWN_MS) || 30000,
  puzzleTtlMs: Number(process.env.PUZZLE_TTL_MS) || 10 * 60 * 1000,
};

if (!config.internalApiKey) {
  throw new Error('INTERNAL_API_KEY is required for the game service.');
}

module.exports = config;
