// SQL for deals (pipeline opportunities).
const { pool } = require('../config/db');
const { buildSet } = require('../utils/helpers');

const EDITABLE_FIELDS = [
  'title',
  'product_id',
  'deal_type',
  'expected_min_inr',
  'expected_max_inr',
  'expected_close_date',
  'next_follow_up_at',
  'first_call_at',
  'notes',
];

const SELECT_WITH_JOINS = `
  SELECT d.*,
         a.name AS account_name, a.lifecycle_stage AS account_stage,
         p.name AS product_name, o.name AS oem_name,
         u.name AS owner_name
  FROM deals d
  JOIN accounts a ON a.id = d.account_id
  LEFT JOIN products p ON p.id = d.product_id
  LEFT JOIN oems o ON o.id = p.oem_id
  LEFT JOIN users u ON u.id = d.owner_id`;

/**
 * Filters:
 *  status: 'open' | 'won' | 'lost'   stage: exact stage
 *  followUp: 'due' -> next follow-up today or overdue
 */
async function list({ stage, status, ownerId, accountId, search, followUp, limit = 500, offset = 0 }) {
  const where = ['d.deleted_at IS NULL', 'a.deleted_at IS NULL'];
  const params = [];

  if (stage) {
    where.push('d.stage = ?');
    params.push(stage);
  }
  if (status === 'open') where.push("d.stage NOT IN ('won','lost')");
  if (status === 'won') where.push("d.stage = 'won'");
  if (status === 'lost') where.push("d.stage = 'lost'");
  if (ownerId) {
    where.push('d.owner_id = ?');
    params.push(ownerId);
  }
  if (accountId) {
    where.push('d.account_id = ?');
    params.push(accountId);
  }
  if (search) {
    where.push('(d.title LIKE ? OR a.name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (followUp === 'due') {
    where.push("d.next_follow_up_at <= CURDATE() AND d.stage NOT IN ('won','lost')");
  }

  const [rows] = await pool.query(
    `${SELECT_WITH_JOINS}
     WHERE ${where.join(' AND ')}
     ORDER BY d.updated_at DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  return rows;
}

async function findById(id, db = pool) {
  const [rows] = await db.query(`${SELECT_WITH_JOINS} WHERE d.id = ? AND d.deleted_at IS NULL`, [id]);
  return rows[0] || null;
}

async function create(data, db = pool) {
  const { clause, values } = buildSet(data);
  const [result] = await db.query(`INSERT INTO deals SET ${clause}`, values);
  return result.insertId;
}

async function update(id, fields, db = pool) {
  if (Object.keys(fields).length === 0) return;
  const { clause, values } = buildSet(fields);
  await db.query(`UPDATE deals SET ${clause} WHERE id = ?`, [...values, id]);
}

async function softDelete(id) {
  await pool.query('UPDATE deals SET deleted_at = NOW() WHERE id = ?', [id]);
}

/** Moves a deal to a stage and keeps won_at / lost_at consistent. */
async function setStage(id, { stage, finalValueInr, lostReason }, db = pool) {
  if (stage === 'won') {
    await db.query(
      `UPDATE deals SET stage = 'won', final_value_inr = ?, won_at = NOW(),
              lost_at = NULL, lost_reason = NULL, next_follow_up_at = NULL
       WHERE id = ?`,
      [finalValueInr, id]
    );
  } else if (stage === 'lost') {
    await db.query(
      `UPDATE deals SET stage = 'lost', lost_reason = ?, lost_at = NOW(),
              won_at = NULL, next_follow_up_at = NULL
       WHERE id = ?`,
      [lostReason, id]
    );
  } else {
    await db.query(
      'UPDATE deals SET stage = ?, won_at = NULL, lost_at = NULL, lost_reason = NULL WHERE id = ?',
      [stage, id]
    );
  }
}

async function addStageHistory({ dealId, fromStage, toStage, changedBy }, db = pool) {
  await db.query(
    'INSERT INTO deal_stage_history (deal_id, from_stage, to_stage, changed_by) VALUES (?, ?, ?, ?)',
    [dealId, fromStage, toStage, changedBy]
  );
}

async function getStageHistory(dealId) {
  const [rows] = await pool.query(
    `SELECT h.*, u.name AS changed_by_name
     FROM deal_stage_history h LEFT JOIN users u ON u.id = h.changed_by
     WHERE h.deal_id = ? ORDER BY h.id DESC`,
    [dealId]
  );
  return rows;
}

async function findRenewalDealForSubscription(subscriptionId, db = pool) {
  const [rows] = await db.query(
    `SELECT * FROM deals
     WHERE parent_subscription_id = ? AND deleted_at IS NULL AND stage NOT IN ('won','lost')
     ORDER BY id DESC LIMIT 1`,
    [subscriptionId]
  );
  return rows[0] || null;
}

async function listOpenByAccount(accountId, db = pool) {
  const [rows] = await db.query(
    `SELECT id, owner_id FROM deals
     WHERE account_id = ? AND deleted_at IS NULL AND stage NOT IN ('won','lost')`,
    [accountId]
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
  setStage,
  addStageHistory,
  getStageHistory,
  findRenewalDealForSubscription,
  listOpenByAccount,
};
