const { spawn } = require('child_process');
const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');

const rootDir = path.join(__dirname, '..', '..');

dotenv.config({ path: path.join(rootDir, '.env'), quiet: true });

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is required. Add it to .env at the project root.');
  process.exit(1);
}

const internalApiKey =
  process.env.INTERNAL_API_KEY || crypto.randomBytes(32).toString('hex');

const sharedEnv = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '24h',
  INTERNAL_API_KEY: internalApiKey,
  COOKIE_NAME: process.env.COOKIE_NAME || 'token',
  AUTH_SERVICE_URL: process.env.AUTH_SERVICE_URL || 'http://localhost:4001',
  GAME_SERVICE_URL: process.env.GAME_SERVICE_URL || 'http://localhost:4002',
  SCORE_SERVICE_URL: process.env.SCORE_SERVICE_URL || 'http://localhost:4003',
  MQTT_URL: process.env.MQTT_URL || 'mqtt://localhost:1883',
  EVENT_TOPIC_PREFIX: process.env.EVENT_TOPIC_PREFIX || 'banana/events',
  EVENTS_TOPIC: process.env.EVENTS_TOPIC || 'banana/events/#',
  BANANA_API_URL:
    process.env.BANANA_API_URL || 'https://marcconrad.com/uob/banana/api.php',
};

const definitions = [
  {
    name: 'broker',
    entry: 'backend/services/event-broker/src/server.js',
    port: 4004,
    healthPath: '/health',
    env: { MQTT_PORT: '1883', BROKER_HTTP_PORT: '4004' },
  },
  {
    name: 'auth',
    entry: 'backend/services/auth-service/src/server.js',
    port: 4001,
    healthPath: '/health',
    env: { PORT: '4001' },
  },
  {
    name: 'game',
    entry: 'backend/services/game-service/src/server.js',
    port: 4002,
    healthPath: '/health',
    env: { PORT: '4002' },
  },
  {
    name: 'score',
    entry: 'backend/services/score-service/src/server.js',
    port: 4003,
    healthPath: '/health',
    env: { PORT: '4003' },
  },
  {
    name: 'gateway',
    entry: 'backend/gateway/src/server.js',
    port: 3000,
    healthPath: '/api/health',
    env: { PORT: '3000', PUBLIC_DIR: path.join(rootDir, 'frontend') },
  },
];

const children = new Map();
let shuttingDown = false;

function prefix(name, chunk) {
  String(chunk)
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .forEach((line) => console.log(`[${name}] ${line}`));
}

function startService(definition) {
  const child = spawn(process.execPath, [path.join(rootDir, definition.entry)], {
    cwd: rootDir,
    env: { ...process.env, ...sharedEnv, ...definition.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  children.set(definition.name, child);

  child.stdout.on('data', (chunk) => prefix(definition.name, chunk));
  child.stderr.on('data', (chunk) => prefix(definition.name, chunk));

  child.on('exit', (code, signal) => {
    children.delete(definition.name);

    if (!shuttingDown) {
      console.error(`[${definition.name}] exited (code=${code}, signal=${signal})`);
      shutdown(1);
    }
  });

  return child;
}

async function waitForHealth(definition) {
  const deadline = Date.now() + 15000;
  const url = `http://localhost:${definition.port}${definition.healthPath}`;

  while (Date.now() < deadline) {
    if (shuttingDown) return false;

    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch (err) {
      // Service is not accepting connections yet.
    }

    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  return false;
}

async function main() {
  console.log('Starting Banana Quest service stack');
  console.log('MQTT broker :1883 (health :4004)');
  console.log('Auth service:4001');
  console.log('Game service:4002');
  console.log('Score service:4003');
  console.log('Gateway     :3000');

  startService(definitions[0]);
  await waitForHealth(definitions[0]);

  for (const definition of definitions.slice(1)) {
    startService(definition);
  }

  for (const definition of definitions) {
    const ready = await waitForHealth(definition);

    if (ready) {
      console.log(`[${definition.name}] ready on port ${definition.port}`);
    } else if (children.has(definition.name)) {
      console.warn(
        `[${definition.name}] not responding on port ${definition.port} (check logs)`
      );
    }
  }

  console.log('Gateway ready: http://localhost:3000');
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const [name, child] of children) {
    console.log(`[${name}] stopping`);
    child.kill();
  }

  setTimeout(() => process.exit(exitCode), 1500).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

main().catch((err) => {
  console.error(err);
  shutdown(1);
});
