const { randomUUID } = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const config = require('./config');
const gameRoutes = require('./routes/gameRoutes');
const eventPublisher = require('./services/eventPublisher');
const { getCircuitStatus } = require('./services/bananaService');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());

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

app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: config.serviceName,
    eventPublisher: {
      connected: eventPublisher.isConnected(),
      broker: config.mqttUrl,
    },
    bananaApi: getCircuitStatus(),
  });
});

app.use('/api/game', gameRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  console.error('Unhandled error:', err);
  return res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
