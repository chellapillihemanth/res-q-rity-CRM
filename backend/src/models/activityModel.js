// SQL for activities: calls, meetings, emails, WhatsApp messages and notes.
const { pool } = require('../config/db');
const { buildSet } = require('../utils/helpers');

const EDITABLE_FIELDS = ['type', 'direction', 'outcome', 'notes', 'duration_seconds', 'contact_id'];

const SELECT_WITH_JOINS = `
  SELECT ac.*,
         u.name AS user_name,
         a.name AS account_name, a.lifecycle_stage AS account_stage,
         c.name AS contact_name, c.phone AS contact_phone,
         d.title AS deal_title
  FROM activities ac
  JOIN accounts a ON a.id = ac.account_id
  LEFT JOIN users u ON u.id = ac.user_id
  LEFT JOIN contacts c ON c.id = ac.contact_id
  LEFT JOIN deals d ON d.id = ac.deal_id`;

/** Filters: accountId, dealId, userId, type, from/to ('YYYY-MM-DD', inclusive). Newest first. */
async function list({ accountId, dealId, userId, type, from, to, limit = 100, offset = 0 }) {
  const where = ['ac.deleted_at IS NULL'];
  const params = [];
  if (accountId) {
    where.push('ac.account_id = ?');
    params.push(accountId);
  }
  if (dealId) {
    where.push('ac.deal_id = ?');
    params.push(dealId);
  }
  if (userId) {
    where.push('ac.user_id = ?');
    params.push(userId);
  }
  if (type) {
    where.push('ac.type = ?');
    params.push(type);
  }
  if (from) {
    where.push('ac.occurred_at >= ?');
    params.push(from);
  }
  if (to) {
    where.push('ac.occurred_at < DATE_ADD(?, INTERVAL 1 DAY)');
    params.push(to);
  }
  const [rows] = await pool.query(
    `${SELECT_WITH_JOINS}
     WHERE ${where.join(' AND ')}
     ORDER BY ac.occurred_at DESC, ac.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  return rows;
}

async function findById(id, db = pool) {
  const [rows] = await db.query(`${SELECT_WITH_JOINS} WHERE ac.id = ? AND ac.deleted_at IS NULL`, [id]);
  return rows[0] || null;
}

/** If occurred_at is not given, the database time (NOW, India time) is used. */
async function create(data, db = pool) {
  const fields = { ...data };
  let extra = '';
  if (!fields.occurred_at) {
    delete fields.occurred_at;
    extra = ', occurred_at = NOW()';
  }
  const { clause, values } = buildSet(fields);
  const [result] = await db.query(`INSERT INTO activities SET ${clause}${extra}`, values);
  return result.insertId;
}

async function update(id, fields, db = pool) {
  if (Object.keys(fields).length === 0) return;
  const { clause, values } = buildSet(fields);
  await db.query(`UPDATE activities SET ${clause} WHERE id = ?`, [...values, id]);
}

async function softDelete(id) {
  await pool.query('UPDATE activities SET deleted_at = NOW() WHERE id = ?', [id]);
}

/** True if the given 'YYYY-MM-DD HH:MM[:SS]' is more than 5 minutes in the future (India time). */
async function isInFuture(dateTime) {
  const [[row]] = await pool.query('SELECT ? > NOW() + INTERVAL 5 MINUTE AS future', [dateTime]);
  return Boolean(row.future);
}

module.exports = { EDITABLE_FIELDS, list, findById, create, update, softDelete, isInFuture };
