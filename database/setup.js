// Creates the database (if needed) and runs every SQL file in database/migrations in order.
// Usage: node database/setup.js [--drop]      (--drop deletes the database first)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function setup({ drop = false, dbName } = {}) {
  const name = dbName || process.env.DB_NAME || 'obrs';
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });
  if (drop) await conn.query(`DROP DATABASE IF EXISTS \`${name}\``);
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${name}\``);
  const dir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    await conn.query(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (require.main === module) console.log('applied', f);
  }
  await conn.end();
}

module.exports = setup;

if (require.main === module) {
  setup({ drop: process.argv.includes('--drop') })
    .then(() => console.log('Database ready.'))
    .catch((e) => { console.error('Database setup failed:', e.message); process.exit(1); });
}
