// Creates the database (if missing) and all tables from schema.sql.
// Safe to run many times: every statement uses CREATE ... IF NOT EXISTS.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../config/env');

async function migrate() {
  const { database, ...serverConfig } = env.db;

  const conn = await mysql.createConnection({ ...serverConfig, multipleStatements: true });
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conn.query(`USE \`${database}\``);

  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await conn.query(sql);
  await conn.end();

  console.log(`[migrate] schema applied to "${database}"`);
}

migrate().catch((err) => {
  console.error('[migrate] failed:', err.message);
  process.exit(1);
});
