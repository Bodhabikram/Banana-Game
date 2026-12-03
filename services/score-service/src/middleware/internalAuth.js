const crypto = require('crypto');
const config = require('../config');

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));

  if (leftBuffer.length !== rightBuffer.length) return false;

  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function requireInternalKey(req, res, next) {
  const providedKey = req.get('x-internal-key');

  if (!providedKey || !safeEqual(providedKey, config.internalApiKey)) {
    return res.status(401).json({ error: 'Invalid internal service key' });
  }

  return next();
}

module.exports = requireInternalKey;
