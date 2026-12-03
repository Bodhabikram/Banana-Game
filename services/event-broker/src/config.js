const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });
dotenv.config({ path: path.join(__dirname, '..', '..', '..', '.env'), quiet: true });

module.exports = {
  serviceName: 'event-broker',
  mqttPort: Number(process.env.MQTT_PORT) || 1883,
  httpPort: Number(process.env.BROKER_HTTP_PORT) || 4004,
  nodeEnv: process.env.NODE_ENV || 'development',
};
