const { tokenFromRequest, verifySessionToken } = require('../services/tokenService');

function requireAuth(req, res, next) {
  const token = tokenFromRequest(req);

  if (!token) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  try {
    const { user, session } = verifySessionToken(token);
    req.user = user;
    req.session = session;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}

module.exports = requireAuth;
