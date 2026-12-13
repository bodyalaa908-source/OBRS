// Central place for configuration read from environment variables (.env).
require('dotenv').config();

module.exports = {
  isTest: process.env.NODE_ENV === 'test',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 3000),
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'obrs',
  },
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-secret',
  gatewaySecret: process.env.GATEWAY_SECRET || 'dev-gateway-secret',
  deliveryFee: Number(process.env.DELIVERY_FEE || 30),
  showDevLinks: process.env.DEV_SHOW_LINKS === 'true',
  pageSize: 20,
  confirmWindowHours: 48,
  bcryptRounds: process.env.NODE_ENV === 'test' ? 4 : 10,
};
