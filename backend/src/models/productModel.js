// SQL for products (the tools we sell, each belongs to an OEM).
const { pool } = require('../config/db');
const { buildSet } = require('../utils/helpers');

const EDITABLE_FIELDS = ['oem_id', 'name', 'category'];

async function list({ oemId } = {}) {
  const params = [];
  let where = 'p.deleted_at IS NULL';
  if (oemId) {
    where += ' AND p.oem_id = ?';
    params.push(oemId);
  }
  const [rows] = await pool.query(
    `SELECT p.*, o.name AS oem_name FROM products p JOIN oems o ON o.id = p.oem_id
     WHERE ${where} ORDER BY o.name, p.name`,
    params
  );
  return rows;
}

async function findById(id) {
  const [rows] = await pool.query(
    `SELECT p.*, o.name AS oem_name FROM products p JOIN oems o ON o.id = p.oem_id
     WHERE p.id = ? AND p.deleted_at IS NULL`,
    [id]
  );
  return rows[0] || null;
}

async function create(data) {
  const { clause, values } = buildSet(data);
  const [result] = await pool.query(`INSERT INTO products SET ${clause}`, values);
  return result.insertId;
}

async function update(id, fields) {
  if (Object.keys(fields).length === 0) return;
  const { clause, values } = buildSet(fields);
  await pool.query(`UPDATE products SET ${clause} WHERE id = ?`, [...values, id]);
}

async function softDelete(id) {
  await pool.query('UPDATE products SET deleted_at = NOW() WHERE id = ?', [id]);
}

module.exports = { EDITABLE_FIELDS, list, findById, create, update, softDelete };
