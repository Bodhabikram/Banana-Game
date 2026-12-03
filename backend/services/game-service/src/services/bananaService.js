const config = require('../config');

let consecutiveFailures = 0;
let circuitOpenUntil = 0;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assertCircuitClosed() {
  if (Date.now() < circuitOpenUntil) {
    const error = new Error('Banana API circuit breaker is open');
    error.status = 503;
    throw error;
  }
}

function recordFailure() {
  consecutiveFailures += 1;

  if (consecutiveFailures >= config.bananaBreakerThreshold) {
    circuitOpenUntil = Date.now() + config.bananaBreakerCooldownMs;
    consecutiveFailures = 0;
  }
}

function recordSuccess() {
  consecutiveFailures = 0;
  circuitOpenUntil = 0;
}

function validatePuzzle(data) {
  if (!data || typeof data.question !== 'string' || data.question.trim() === '') {
    throw new Error('Banana API returned no puzzle image');
  }

  const solution = Number(data.solution);

  if (!Number.isInteger(solution) || solution < 0 || solution > 9) {
    throw new Error('Banana API returned an invalid solution');
  }

  let imageUrl;

  try {
    imageUrl = new URL(data.question);
  } catch (err) {
    throw new Error('Banana API returned an invalid image URL');
  }

  if (imageUrl.protocol !== 'https:' && imageUrl.protocol !== 'http:') {
    throw new Error('Banana API returned an unsupported image URL');
  }

  return { image: data.question, solution };
}

async function fetchPuzzle() {
  assertCircuitClosed();

  let lastError = null;

  for (let attempt = 0; attempt <= config.bananaRetries; attempt += 1) {
    try {
      const response = await fetch(config.bananaApiUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; BananaGame/2.0)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(config.bananaTimeoutMs),
      });

      if (!response.ok) {
        const error = new Error(`Banana API returned status ${response.status}`);
        error.retryable = response.status >= 500 || response.status === 429;
        throw error;
      }

      const text = await response.text();
      let data;

      try {
        data = JSON.parse(text);
      } catch (err) {
        const error = new Error('Banana API returned invalid JSON');
        error.retryable = true;
        throw error;
      }

      const puzzle = validatePuzzle(data);

      recordSuccess();
      return puzzle;
    } catch (err) {
      lastError = err;

      const retryable = err.retryable !== false;

      if (attempt < config.bananaRetries && retryable) {
        await delay(250 * 2 ** attempt);
        continue;
      }

      recordFailure();
      break;
    }
  }

  const error = new Error(
    `Banana API request failed: ${lastError ? lastError.message : 'unknown error'}`
  );
  error.status = 502;
  throw error;
}

function getCircuitStatus() {
  return {
    failures: consecutiveFailures,
    open: Date.now() < circuitOpenUntil,
    retryAfterMs: Math.max(0, circuitOpenUntil - Date.now()),
  };
}

module.exports = { fetchPuzzle, validatePuzzle, getCircuitStatus };
