const config = require('../config');
const { verifyToken } = require('../services/authClient');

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

async function requireAuth(req, res, next) {
  const token = tokenFromRequest(req);

  if (!token) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  try {
    const result = await verifyToken(token, req.id);

    if (!result) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }

    req.user = result.user;
    req.authSession = result.session;
    return next();
  } catch (err) {
    if (err.status === 503) {
      return res.status(503).json({ error: 'Authentication service unavailable' });
    }

    console.error(
      JSON.stringify({
        service: 'score-service',
        message: 'Authentication check failed',
        requestId: req.id,
        error: err.message,
      })
    );

    return res.status(502).json({ error: 'Authentication check failed' });
  }
}

module.exports = requireAuth;
