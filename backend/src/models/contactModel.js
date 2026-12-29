// SQL for client contacts (POCs) that belong to an account.
const { pool } = require('../config/db');
const { buildSet } = require('../utils/helpers');

const EDITABLE_FIELDS = ['name', 'title', 'email', 'phone', 'linkedin_url', 'is_primary', 'do_not_call'];

async function listByAccount(accountId) {
  const [rows] = await pool.query(
    `SELECT * FROM contacts WHERE account_id = ? AND deleted_at IS NULL
     ORDER BY is_primary DESC, name`,
    [accountId]
  );
  return rows;
}

async function findById(id) {
  const [rows] = await pool.query('SELECT * FROM contacts WHERE id = ? AND deleted_at IS NULL', [id]);
  return rows[0] || null;
}

async function findByAccountAndEmail(accountId, email, db = pool) {
  const [rows] = await db.query(
    'SELECT * FROM contacts WHERE account_id = ? AND email = ? AND deleted_at IS NULL LIMIT 1',
    [accountId, email]
  );
  return rows[0] || null;
}

async function create(data, db = pool) {
  const { clause, values } = buildSet(data);
  const [result] = await db.query(`INSERT INTO contacts SET ${clause}`, values);
  return result.insertId;
}

async function update(id, fields, db = pool) {
  if (Object.keys(fields).length === 0) return;
  const { clause, values } = buildSet(fields);
  await db.query(`UPDATE contacts SET ${clause} WHERE id = ?`, [...values, id]);
}

/** Only one primary contact per account. */
async function clearPrimary(accountId, db = pool) {
  await db.query('UPDATE contacts SET is_primary = 0 WHERE account_id = ?', [accountId]);
}

async function softDelete(id) {
  await pool.query('UPDATE contacts SET deleted_at = NOW() WHERE id = ?', [id]);
}

module.exports = {
  EDITABLE_FIELDS,
  listByAccount,
  findById,
  findByAccountAndEmail,
  create,
  update,
  clearPrimary,
  softDelete,
};
