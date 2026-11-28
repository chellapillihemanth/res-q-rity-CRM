// SQL for the users table. Never returns password_hash except in findByEmailWithPassword.
const { pool } = require('../config/db');
const { buildSet } = require('../utils/helpers');

const PUBLIC_COLUMNS = 'u.id, u.name, u.email, u.role, u.is_active, u.created_at, u.updated_at';

async function findById(id, db = pool) {
  const [rows] = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users u WHERE u.id = ?`, [id]);
  return rows[0] || null;
}

async function findByEmailWithPassword(email) {
  const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
  return rows[0] || null;
}

async function list() {
  const [rows] = await pool.query(
    `SELECT ${PUBLIC_COLUMNS},
            (SELECT MAX(s.login_at) FROM user_sessions s WHERE s.user_id = u.id) AS last_login_at,
            (SELECT COUNT(*) FROM accounts a WHERE a.owner_id = u.id AND a.deleted_at IS NULL) AS account_count,
            (SELECT COUNT(*) FROM deals d WHERE d.owner_id = u.id AND d.deleted_at IS NULL
               AND d.stage NOT IN ('won','lost')) AS open_deal_count
     FROM users u
     ORDER BY u.is_active DESC, u.name`
  );
  return rows;
}

async function listActiveAdmins() {
  const [rows] = await pool.query(
    "SELECT id, name, email FROM users WHERE role = 'admin' AND is_active = 1"
  );
  return rows;
}

async function create({ name, email, passwordHash, role }) {
  const [result] = await pool.query(
    'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
    [name, email, passwordHash, role]
  );
  return result.insertId;
}

async function update(id, fields, db = pool) {
  if (Object.keys(fields).length === 0) return;
  const { clause, values } = buildSet(fields);
  await db.query(`UPDATE users SET ${clause} WHERE id = ?`, [...values, id]);
}

module.exports = { findById, findByEmailWithPassword, list, listActiveAdmins, create, update };
