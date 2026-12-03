const app = require('./app');
const config = require('./config');
const eventConsumer = require('./services/eventConsumer');

eventConsumer.start();

const server = app.listen(config.port, () => {
  console.log(
    `${config.serviceName} listening on http://localhost:${config.port} (${config.nodeEnv})`
  );
  console.log(`Auth service: ${config.authServiceUrl}`);
  console.log(`MQTT broker: ${config.mqttUrl}`);
});

function shutdown(signal) {
  console.log(`${config.serviceName} shutting down (${signal})`);

  eventConsumer.stop();

  server.close(() => {
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
