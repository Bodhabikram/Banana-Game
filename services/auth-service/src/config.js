const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });
dotenv.config({ path: path.join(__dirname, '..', '..', '..', '.env'), quiet: true });

function resolveDbPath(value) {
  const fallback = path.join(__dirname, '..', 'data', 'auth.db');
  if (!value) return fallback;
  return path.isAbsolute(value) ? value : path.resolve(__dirname, '..', value);
}

const config = {
  serviceName: 'auth-service',
  port: Number(process.env.PORT) || 4001,
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  jwtIssuer: process.env.JWT_ISSUER || 'banana-auth-service',
  jwtAudience: process.env.JWT_AUDIENCE || 'banana-services',
  internalApiKey: process.env.INTERNAL_API_KEY,
  cookieName: process.env.COOKIE_NAME || 'token',
  authDbPath: resolveDbPath(process.env.AUTH_DB_PATH),
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || 12,
  passwordMinLength: Number(process.env.PASSWORD_MIN_LENGTH) || 8,
  passwordMaxBytes: 72,
};

if (!config.jwtSecret) {
  throw new Error('JWT_SECRET is required for the auth service.');
}

if (!config.internalApiKey) {
  throw new Error('INTERNAL_API_KEY is required for the auth service.');
}

module.exports = config;
