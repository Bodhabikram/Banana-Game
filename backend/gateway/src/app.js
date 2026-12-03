const { randomUUID } = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const config = require('./config');
const createProxy = require('./services/proxy');
const requireAuth = require('./middleware/requireAuth');
const requireSameOrigin = require('./middleware/requireSameOrigin');

const app = express();

app.disable('x-powered-by');
app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
      directives: {
        'img-src': ["'self'", 'data:', 'https:'],
      },
    },
  })
);

app.use((req, res, next) => {
  req.id = req.get('x-request-id') || randomUUID();
  res.set('x-request-id', req.id);

  const startedAt = Date.now();

  res.on('finish', () => {
    console.log(
      JSON.stringify({
        service: config.serviceName,
        requestId: req.id,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
      })
    );
  });

  next();
});

app.use(cookieParser());
app.use(requireSameOrigin);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: config.serviceName });
});

const authProxy = createProxy(config.authServiceUrl, {
  timeoutMs: config.proxyTimeoutMs,
  rewritePath: (path) => path.replace(/^\/api\/auth/, '/api/v1/auth'),
});

const gameProxy = createProxy(config.gameServiceUrl, {
  timeoutMs: config.proxyTimeoutMs,
});

const scoreProxy = createProxy(config.scoreServiceUrl, {
  timeoutMs: config.proxyTimeoutMs,
  rewritePath: (path) => path.replace(/^\/api\/scores/, '/api/v1/scores'),
});

app.use('/api/auth', authProxy);
app.use('/api/game', requireAuth, gameProxy);
app.use('/api/scores', requireAuth, scoreProxy);

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use(express.static(config.publicDir));

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, req, res, next) => {
  console.error('Unhandled gateway error:', err);

  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = app;
