// Runs before every Jest test file: point the app at the separate test database.
require('dotenv').config();
process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.DB_NAME_TEST || 'obrs_test';
process.env.DEV_SHOW_LINKS = 'true';
