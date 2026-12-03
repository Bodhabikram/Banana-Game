const mqtt = require('mqtt');
const config = require('../config');

let client = null;

function log(message, extra = {}) {
  console.log(
    JSON.stringify({
      service: config.serviceName,
      message,
      ...extra,
    })
  );
}

function getClient() {
  if (client) return client;

  client = mqtt.connect(config.mqttUrl, {
    clientId: config.mqttClientId,
    clean: true,
    reconnectPeriod: 1000,
    connectTimeout: config.mqttConnectTimeoutMs,
  });

  client.on('connect', () => {
    log('Event publisher connected', { broker: config.mqttUrl });
  });

  client.on('close', () => {
    log('Event publisher disconnected');
  });

  client.on('error', (err) => {
    log('Event publisher error', { error: err.message });
  });

  return client;
}

function waitForConnection(mqttClient) {
  if (mqttClient.connected) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let settled = false;

    const timer = setTimeout(() => {
      finish(new Error('Event broker connection timed out'));
    }, config.mqttConnectTimeoutMs);

    function cleanup() {
      clearTimeout(timer);
      mqttClient.off('connect', onConnect);
      mqttClient.off('error', onError);
    }

    function finish(err) {
      if (settled) return;
      settled = true;
      cleanup();

      if (err) reject(err);
      else resolve();
    }

    function onConnect() {
      finish();
    }

    function onError(err) {
      finish(err);
    }

    mqttClient.once('connect', onConnect);
    mqttClient.once('error', onError);

    if (mqttClient.connected) finish();
  });
}

async function publish(topic, event) {
  const mqttClient = getClient();

  try {
    await waitForConnection(mqttClient);
  } catch (err) {
    const error = new Error('Event broker unavailable');
    error.status = 503;
    throw error;
  }

  try {
    await new Promise((resolve, reject) => {
      mqttClient.publish(
        topic,
        JSON.stringify(event),
        { qos: 1, retain: false },
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  } catch (err) {
    const error = new Error('Event publish failed');
    error.status = 503;
    throw error;
  }
}

function isConnected() {
  return Boolean(client && client.connected);
}

module.exports = { publish, isConnected };
