const { randomUUID } = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');
const sessionModel = require('../models/sessionModel');

function issueSession(user, meta = {}) {
  const jti = randomUUID();

  const token = jwt.sign(
    { id: user.id, username: user.username },
    config.jwtSecret,
    {
      subject: String(user.id),
      expiresIn: config.jwtExpiresIn,
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
      jwtid: jti,
    }
  );

  const payload = jwt.decode(token);

  sessionModel.createSession({
    userId: user.id,
    jti,
    expiresAt: payload.exp,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  return { token, jti, expiresAt: payload.exp };
}

function verifySessionToken(token) {
  const payload = jwt.verify(token, config.jwtSecret, {
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
  });

  const userId = Number(payload.sub);

  if (!Number.isInteger(userId) || !payload.jti) {
    throw new Error('Invalid token payload');
  }

  const session = sessionModel.findActive(payload.jti, userId);

  if (!session) {
    throw new Error('Session is expired or revoked');
  }

  return {
    user: { id: userId, username: payload.username },
    session,
  };
}

function tokenFromRequest(req) {
  if (req.cookies && req.cookies[config.cookieName]) {
    return req.cookies[config.cookieName];
  }

  const authorization = req.get('authorization') || '';

  if (authorization.startsWith('Bearer ')) {
    return authorization.slice('Bearer '.length);
  }

  return null;
}

function cookieOptions(expiresAt) {
  const options = {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.nodeEnv === 'production',
    path: '/',
  };

  if (expiresAt) {
    options.maxAge = Math.max(0, expiresAt * 1000 - Date.now());
  }

  return options;
}

module.exports = {
  issueSession,
  verifySessionToken,
  tokenFromRequest,
  cookieOptions,
};
