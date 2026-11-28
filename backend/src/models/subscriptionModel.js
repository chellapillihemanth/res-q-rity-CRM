// SQL for subscriptions: a tool sold to a client, with renewal dates and both POCs.
const { pool } = require('../config/db');
const { buildSet } = require('../utils/helpers');

const EDITABLE_FIELDS = [
  'product_id',
  'start_date',
  'term_months',
  'first_renewal_date',
  'next_renewal_date',
  'value_inr',
  'licenses',
  'status',
  'client_contact_id',
  'oem_contact_id',
  'notes',
];

const SELECT_WITH_JOINS = `
  SELECT s.*,
         DATEDIFF(s.next_renewal_date, CURDATE()) AS days_to_renewal,
         a.name AS account_name, a.owner_id, ou.name AS owner_name, ou.email AS owner_email,
         p.name AS product_name, o.id AS oem_id, o.name AS oem_name,
         cc.name AS client_contact_name, cc.email AS client_contact_email, cc.phone AS client_contact_phone,
         oc.name AS oem_contact_name, oc.email AS oem_contact_email, oc.phone AS oem_contact_phone
  FROM subscriptions s
  JOIN accounts a ON a.id = s.account_id
  JOIN products p ON p.id = s.product_id
  JOIN oems o ON o.id = p.oem_id
  LEFT JOIN users ou ON ou.id = a.owner_id
  LEFT JOIN contacts cc ON cc.id = s.client_contact_id
  LEFT JOIN oem_contacts oc ON oc.id = s.oem_contact_id`;

async function list({ accountId, status, dueWithinDays, ownerId }) {
  const where = ['s.deleted_at IS NULL', 'a.deleted_at IS NULL'];
  const params = [];
  if (accountId) {
    where.push('s.account_id = ?');
    params.push(accountId);
  }
  if (status) {
    where.push('s.status = ?');
    params.push(status);
  }
  if (ownerId) {
    where.push('a.owner_id = ?');
    params.push(ownerId);
  }
  if (dueWithinDays) {
    where.push('s.next_renewal_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)');
    params.push(dueWithinDays);
  }
  const [rows] = await pool.query(
    `${SELECT_WITH_JOINS} WHERE ${where.join(' AND ')} ORDER BY s.next_renewal_date ASC`,
    params
  );
  return rows;
}

async function findById(id, db = pool) {
  const [rows] = await db.query(`${SELECT_WITH_JOINS} WHERE s.id = ? AND s.deleted_at IS NULL`, [id]);
  return rows[0] || null;
}

/**
 * If renewal dates are not given, they are calculated in SQL:
 * first_renewal_date = start_date + term_months, next_renewal_date = first_renewal_date.
 */
async function create(data, db = pool) {
  const fields = { ...data };
  const extra = [];
  const extraValues = [];

  if (!fields.first_renewal_date) {
    delete fields.first_renewal_date;
    extra.push('first_renewal_date = DATE_ADD(?, INTERVAL ? MONTH)');
    extraValues.push(fields.start_date, fields.term_months);
  }
  if (!fields.next_renewal_date) {
    delete fields.next_renewal_date;
    if (data.first_renewal_date) {
      extra.push('next_renewal_date = ?');
      extraValues.push(data.first_renewal_date);
    } else {
      extra.push('next_renewal_date = DATE_ADD(?, INTERVAL ? MONTH)');
      extraValues.push(fields.start_date, fields.term_months);
    }
  }

  const { clause, values } = buildSet(fields);
  const setSql = [clause, ...extra].filter(Boolean).join(', ');
  const [result] = await db.query(`INSERT INTO subscriptions SET ${setSql}`, [...values, ...extraValues]);
  return result.insertId;
}

async function update(id, fields, db = pool) {
  if (Object.keys(fields).length === 0) return;
  const { clause, values } = buildSet(fields);
  await db.query(`UPDATE subscriptions SET ${clause} WHERE id = ?`, [...values, id]);
}

async function softDelete(id) {
  await pool.query('UPDATE subscriptions SET deleted_at = NOW() WHERE id = ?', [id]);
}

/** Called when a renewal deal is won: push the renewal date forward by one term. */
async function extendAfterRenewal(id, newValueInr, db = pool) {
  await db.query(
    `UPDATE subscriptions
     SET next_renewal_date = DATE_ADD(next_renewal_date, INTERVAL term_months MONTH),
         value_inr = COALESCE(?, value_inr),
         status = 'active'
     WHERE id = ?`,
    [newValueInr, id]
  );
}

/** Active subscriptions renewing within `maxDays` (includes overdue ones up to 30 days back). */
async function listDueForReminder(maxDays) {
  const [rows] = await pool.query(
    `${SELECT_WITH_JOINS}
     WHERE s.deleted_at IS NULL AND a.deleted_at IS NULL AND s.status = 'active'
       AND s.next_renewal_date BETWEEN DATE_SUB(CURDATE(), INTERVAL 30 DAY)
                                   AND DATE_ADD(CURDATE(), INTERVAL ? DAY)
     ORDER BY s.next_renewal_date`,
    [maxDays]
  );
  return rows;
}

module.exports = {
  EDITABLE_FIELDS,
  list,
  findById,
  create,
  update,
  softDelete,
  extendAfterRenewal,
  listDueForReminder,
};
