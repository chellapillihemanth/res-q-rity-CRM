// SQL for app_settings: small name -> value pairs (values are stored as JSON).
const { pool } = require('../config/db');

async function get(name) {
  const [rows] = await pool.query('SELECT value FROM app_settings WHERE name = ?', [name]);
  return rows[0] ? JSON.parse(rows[0].value) : null;
}

async function set(name, value) {
  await pool.query(
    'INSERT INTO app_settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
    [name, JSON.stringify(value)]
  );
}

module.exports = { get, set };
