const http = require('http');
const https = require('https');

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function createProxy(targetBaseUrl, { timeoutMs = 7000, rewritePath } = {}) {
  const targetUrl = new URL(targetBaseUrl);
  const client = targetUrl.protocol === 'https:' ? https : http;

  return function proxyMiddleware(req, res, next) {
    const originalPath = req.originalUrl || req.url;
    const upstreamPath = rewritePath ? rewritePath(originalPath) : originalPath;
    const upstreamUrl = new URL(upstreamPath, targetBaseUrl);

    const headers = {};

    for (const [name, value] of Object.entries(req.headers)) {
      const lowerName = name.toLowerCase();
      if (HOP_BY_HOP_HEADERS.has(lowerName) || lowerName === 'host') continue;
      headers[name] = value;
    }

    headers.host = upstreamUrl.host;
    headers['x-request-id'] = req.id;
    headers['x-forwarded-for'] = req.ip;
    headers['x-forwarded-proto'] = req.protocol;
    headers['x-forwarded-host'] = req.get('host') || '';

    const options = {
      protocol: upstreamUrl.protocol,
      hostname: upstreamUrl.hostname,
      port: upstreamUrl.port || (upstreamUrl.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: `${upstreamUrl.pathname}${upstreamUrl.search}`,
      headers,
    };

    const proxyRequest = client.request(options, (upstreamResponse) => {
      res.status(upstreamResponse.statusCode || 502);

      for (const [name, value] of Object.entries(upstreamResponse.headers)) {
        if (value !== undefined && !HOP_BY_HOP_HEADERS.has(name.toLowerCase())) {
          res.setHeader(name, value);
        }
      }

      upstreamResponse.pipe(res);
    });

    proxyRequest.setTimeout(timeoutMs, () => {
      proxyRequest.destroy(new Error('Upstream request timed out'));
    });

    proxyRequest.on('error', (err) => {
      console.error(
        JSON.stringify({
          service: 'gateway',
          message: 'Upstream request failed',
          target: targetBaseUrl,
          path: originalPath,
          error: err.message,
        })
      );

      if (!res.headersSent) {
        res.status(502).json({ error: 'Upstream service unavailable' });
      } else {
        res.destroy(err);
      }
    });

    req.on('aborted', () => proxyRequest.destroy());

    if (req.method === 'GET' || req.method === 'HEAD') {
      proxyRequest.end();
    } else {
      req.pipe(proxyRequest);
    }
  };
}

module.exports = createProxy;
