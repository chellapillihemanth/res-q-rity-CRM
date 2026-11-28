// Creates the database (if missing), applies the base schema, then any new migration files.
//
// - schema.sql            = the original (v1) tables. Never edit it for changes.
// - migrations/NNN_*.sql  = every change after v1, applied once each, in name order.
//   Applied migrations are recorded in the schema_migrations table.
//
// Safe to run many times.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../config/env');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

async function migrate() {
  const { database, ...serverConfig } = env.db;

  const conn = await mysql.createConnection({ ...serverConfig, multipleStatements: true });
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conn.query(`USE \`${database}\``);

  // 1. Base schema (CREATE TABLE IF NOT EXISTS - no-op once applied)
  await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

  // 2. Migrations
  await conn.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name VARCHAR(190) PRIMARY KEY,
       applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB`
  );
  const [rows] = await conn.query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.name));

  const files = fs.existsSync(MIGRATIONS_DIR)
    ? fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()
    : [];

  let count = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    console.log(`[migrate] applying ${file}`);
    await conn.query(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
    await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
    count++;
  }

  await conn.end();
  console.log(`[migrate] "${database}" is up to date (${count} new migration${count === 1 ? '' : 's'})`);
}

migrate().catch((err) => {
  console.error('[migrate] failed:', err.message);
  process.exit(1);
});
