const config = require('../config');

async function verifyToken(token, requestId) {
  let response;

  try {
    response = await fetch(`${config.authServiceUrl}/internal/v1/auth/verify`, {
      headers: {
        'x-internal-key': config.internalApiKey,
        authorization: `Bearer ${token}`,
        'x-request-id': requestId,
      },
      signal: AbortSignal.timeout(config.proxyTimeoutMs),
    });
  } catch (err) {
    const error = new Error('Auth service unavailable');
    error.status = 503;
    throw error;
  }

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    const error = new Error(`Auth service returned status ${response.status}`);
    error.status = 503;
    throw error;
  }

  return response.json();
}

module.exports = { verifyToken };
