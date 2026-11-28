// SQL for OEMs (vendors) and their contacts.
const { pool } = require('../config/db');
const { buildSet } = require('../utils/helpers');

const EDITABLE_FIELDS = ['name', 'website', 'notes'];
const CONTACT_FIELDS = ['name', 'title', 'email', 'phone', 'region'];

async function list() {
  const [rows] = await pool.query(
    `SELECT o.*,
            (SELECT COUNT(*) FROM products p WHERE p.oem_id = o.id AND p.deleted_at IS NULL) AS product_count,
            (SELECT COUNT(*) FROM oem_contacts c WHERE c.oem_id = o.id AND c.deleted_at IS NULL) AS contact_count
     FROM oems o WHERE o.deleted_at IS NULL ORDER BY o.name`
  );
  return rows;
}

async function findById(id) {
  const [rows] = await pool.query('SELECT * FROM oems WHERE id = ? AND deleted_at IS NULL', [id]);
  return rows[0] || null;
}

async function create(data) {
  const { clause, values } = buildSet(data);
  const [result] = await pool.query(`INSERT INTO oems SET ${clause}`, values);
  return result.insertId;
}

async function update(id, fields) {
  if (Object.keys(fields).length === 0) return;
  const { clause, values } = buildSet(fields);
  await pool.query(`UPDATE oems SET ${clause} WHERE id = ?`, [...values, id]);
}

async function softDelete(id) {
  await pool.query('UPDATE oems SET deleted_at = NOW() WHERE id = ?', [id]);
}

// ---- OEM contacts ----

async function listContacts(oemId) {
  const params = [];
  let where = 'c.deleted_at IS NULL';
  if (oemId) {
    where += ' AND c.oem_id = ?';
    params.push(oemId);
  }
  const [rows] = await pool.query(
    `SELECT c.*, o.name AS oem_name FROM oem_contacts c JOIN oems o ON o.id = c.oem_id
     WHERE ${where} ORDER BY o.name, c.name`,
    params
  );
  return rows;
}

async function findContactById(id) {
  const [rows] = await pool.query('SELECT * FROM oem_contacts WHERE id = ? AND deleted_at IS NULL', [id]);
  return rows[0] || null;
}

async function createContact(data) {
  const { clause, values } = buildSet(data);
  const [result] = await pool.query(`INSERT INTO oem_contacts SET ${clause}`, values);
  return result.insertId;
}

async function updateContact(id, fields) {
  if (Object.keys(fields).length === 0) return;
  const { clause, values } = buildSet(fields);
  await pool.query(`UPDATE oem_contacts SET ${clause} WHERE id = ?`, [...values, id]);
}

async function softDeleteContact(id) {
  await pool.query('UPDATE oem_contacts SET deleted_at = NOW() WHERE id = ?', [id]);
}

module.exports = {
  EDITABLE_FIELDS,
  CONTACT_FIELDS,
  list,
  findById,
  create,
  update,
  softDelete,
  listContacts,
  findContactById,
  createContact,
  updateContact,
  softDeleteContact,
};
