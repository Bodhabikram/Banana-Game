const express = require('express');
const requireInternalKey = require('../middleware/internalAuth');
const { tokenFromRequest, verifySessionToken } = require('../services/tokenService');

const router = express.Router();

router.get('/auth/verify', requireInternalKey, (req, res) => {
  const token = tokenFromRequest(req);

  if (!token) {
    return res.status(401).json({ error: 'Missing token' });
  }

  try {
    const { user, session } = verifySessionToken(token);

    return res.json({
      user,
      session: {
        jti: session.jti,
        expires_at: session.expires_at,
      },
    });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid, expired, or revoked token' });
  }
});

module.exports = router;
