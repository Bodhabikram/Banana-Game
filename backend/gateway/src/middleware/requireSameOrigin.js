const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function requestOrigin(req) {
  const origin = req.get('origin');

  if (origin) {
    try {
      return new URL(origin).origin;
    } catch (err) {
      return null;
    }
  }

  const referer = req.get('referer');

  if (!referer) return null;

  try {
    return new URL(referer).origin;
  } catch (err) {
    return null;
  }
}

function requireSameOrigin(req, res, next) {
  if (!UNSAFE_METHODS.has(req.method)) return next();

  const origin = requestOrigin(req);
  const expected = `${req.protocol}://${req.get('host')}`;

  if (!origin) {
    return res.status(403).json({ error: 'Origin header is required' });
  }

  if (origin !== expected) {
    return res.status(403).json({ error: 'Cross-origin request rejected' });
  }

  return next();
}

module.exports = requireSameOrigin;
