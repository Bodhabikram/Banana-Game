const app = require('./app');
const config = require('./config');

const server = app.listen(config.port, () => {
  console.log(
    `${config.serviceName} listening on http://localhost:${config.port} (${config.nodeEnv})`
  );
  console.log(`Auth service: ${config.authServiceUrl}`);
  console.log(`Game service: ${config.gameServiceUrl}`);
  console.log(`Score service: ${config.scoreServiceUrl}`);
});

function shutdown(signal) {
  console.log(`${config.serviceName} received ${signal}, shutting down`);
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
