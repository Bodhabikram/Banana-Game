const http = require('http');
const net = require('net');
const { Aedes } = require('aedes');
const config = require('./config');

function log(message, extra = {}) {
  console.log(
    JSON.stringify({
      service: config.serviceName,
      message,
      ...extra,
    })
  );
}

async function main() {
  const aedes = await Aedes.createBroker();
  const mqttServer = net.createServer(aedes.handle);

  const healthServer = http.createServer((req, res) => {
    if (req.url !== '/health') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
      return;
    }

    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'ok',
        service: config.serviceName,
        connectedClients: aedes.connectedClients,
      })
    );
  });

  aedes.on('client', (client) => {
    log('Client connected', { clientId: client.id });
  });

  aedes.on('clientDisconnect', (client) => {
    log('Client disconnected', { clientId: client.id });
  });

  aedes.on('subscribe', (subscriptions, client) => {
    log('Client subscribed', {
      clientId: client ? client.id : null,
      topics: subscriptions.map((subscription) => subscription.topic),
    });
  });

  aedes.on('publish', (packet, client) => {
    if (!client) return;

    log('Message published', {
      clientId: client.id,
      topic: packet.topic,
      qos: packet.qos,
    });
  });

  aedes.on('clientError', (client, err) => {
    log('Client error', {
      clientId: client ? client.id : null,
      error: err.message,
    });
  });

  function shutdown(signal) {
    log('Shutting down', { signal });

    mqttServer.close(() => {
      healthServer.close(() => {
        aedes.close(() => process.exit(0));
      });
    });

    setTimeout(() => process.exit(1), 5000).unref();
  }

  mqttServer.listen(config.mqttPort, () => {
    log('MQTT broker listening', { port: config.mqttPort });
  });

  healthServer.listen(config.httpPort, () => {
    log('Health server listening', { port: config.httpPort });
  });

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  log('Broker failed to start', { error: err.message });
  process.exit(1);
});
