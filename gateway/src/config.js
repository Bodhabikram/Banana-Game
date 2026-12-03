const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });
dotenv.config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });

function trimTrailingSlash(value) {
  return String(value).replace(/\/+$/, '');
}

function resolvePublicDir(value) {
  const fallback = path.join(__dirname, '..', '..', 'public');
  if (!value) return fallback;
  return path.isAbsolute(value) ? value : path.resolve(__dirname, '..', value);
}

const config = {
  serviceName: 'gateway',
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  authServiceUrl: trimTrailingSlash(process.env.AUTH_SERVICE_URL || 'http://localhost:4001'),
  gameServiceUrl: trimTrailingSlash(process.env.GAME_SERVICE_URL || 'http://localhost:4002'),
  scoreServiceUrl: trimTrailingSlash(process.env.SCORE_SERVICE_URL || 'http://localhost:4003'),
  internalApiKey: process.env.INTERNAL_API_KEY,
  cookieName: process.env.COOKIE_NAME || 'token',
  proxyTimeoutMs: Number(process.env.PROXY_TIMEOUT_MS) || 7000,
  publicDir: resolvePublicDir(process.env.PUBLIC_DIR),
};

if (!config.internalApiKey) {
  throw new Error('INTERNAL_API_KEY is required for the gateway.');
}

module.exports = config;
