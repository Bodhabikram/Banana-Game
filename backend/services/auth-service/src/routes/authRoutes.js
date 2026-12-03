const express = require('express');
const bcrypt = require('bcryptjs');
const config = require('../config');
const userModel = require('../models/userModel');
const sessionModel = require('../models/sessionModel');
const requireAuth = require('../middleware/requireAuth');
const rateLimit = require('../middleware/rateLimit');
const {
  issueSession,
  verifySessionToken,
  tokenFromRequest,
  cookieOptions,
} = require('../services/tokenService');
const { validateRegistration, validateLogin } = require('../services/validation');

const router = express.Router();

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many registration attempts. Please try again later.',
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many login attempts. Please try again later.',
  keyGenerator: (req) => {
    const identifier = req.body && req.body.identifier;
    return `${req.ip}:${String(identifier || '').toLowerCase()}`;
  },
});

router.post('/register', registerLimiter, async (req, res, next) => {
  const body = req.body || {};
  const username = typeof body.username === 'string' ? body.username.trim() : body.username;
  const email = typeof body.email === 'string' ? body.email.trim() : body.email;
  const password = body.password;

  const problem = validateRegistration({ username, email, password });
  if (problem) return res.status(400).json({ error: problem });

  if (userModel.findByUsername(username)) {
    return res.status(409).json({ error: 'Username already taken' });
  }

  if (userModel.findByEmail(email)) {
    return res.status(409).json({ error: 'Email already registered' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
    userModel.createUser(username, email, passwordHash);
    return res.status(201).json({ message: 'Account created. You can now log in.' });
  } catch (err) {
    if (String(err.code).startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({ error: 'Username or email already registered' });
    }

    return next(err);
  }
});

router.post('/login', loginLimiter, async (req, res, next) => {
  const body = req.body || {};
  const identifier =
    typeof body.identifier === 'string' ? body.identifier.trim() : body.identifier;
  const password = body.password;

  const problem = validateLogin({ identifier, password });
  if (problem) return res.status(400).json({ error: problem });

  try {
    const user = identifier.includes('@')
      ? userModel.findByEmail(identifier)
      : userModel.findByUsername(identifier);

    const passwordMatches = user && (await bcrypt.compare(password, user.password_hash));

    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid username/email or password' });
    }

    const { token, expiresAt } = issueSession(user, {
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });

    res.cookie(config.cookieName, token, cookieOptions(expiresAt));

    return res.json({
      message: 'Logged in',
      username: user.username,
      user: { id: user.id, username: user.username },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (req, res) => {
  const token = tokenFromRequest(req);

  if (token) {
    try {
      const { user, session } = verifySessionToken(token);
      sessionModel.revoke(session.jti, user.id);
    } catch (err) {
      // The cookie is cleared even when the token is already invalid or expired.
    }
  }

  res.clearCookie(config.cookieName, cookieOptions());
  return res.json({ message: 'Logged out' });
});

router.post('/logout-all', requireAuth, (req, res) => {
  const result = sessionModel.revokeAll(req.user.id);
  res.clearCookie(config.cookieName, cookieOptions());
  return res.json({ message: 'Logged out of all sessions', revoked: result.changes });
});

router.get('/me', requireAuth, (req, res) => {
  const user = userModel.findById(req.user.id);

  if (!user) {
    return res.status(401).json({ error: 'Account no longer exists' });
  }

  return res.json(user);
});

router.get('/sessions', requireAuth, (req, res) => {
  return res.json({ sessions: sessionModel.listActive(req.user.id) });
});

router.delete('/sessions/:jti', requireAuth, (req, res) => {
  const result = sessionModel.revoke(req.params.jti, req.user.id);

  if (!result.changes) {
    return res.status(404).json({ error: 'Session not found' });
  }

  if (req.session.jti === req.params.jti) {
    res.clearCookie(config.cookieName, cookieOptions());
  }

  return res.json({ message: 'Session revoked' });
});

module.exports = router;
