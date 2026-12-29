// SQL for accounts (companies). Prospects, leads and customers all live here.
const { pool } = require('../config/db');
const { buildSet } = require('../utils/helpers');

const EDITABLE_FIELDS = [
  'name',
  'domain',
  'website',
  'industry',
  'employee_count',
  'city',
  'linkedin_url',
  'source',
  'apollo_id',
  'notes',
];

// Prospect status tabs. A prospect is always in exactly one of the first three.
const NOT_REACHED_OUTCOMES = "('no_answer','busy','left_message','wrong_number')";
const VIEWS = {
  new: "a.lifecycle_stage = 'prospect' AND a.last_activity_at IS NULL",
  trying: `a.lifecycle_stage = 'prospect' AND a.last_activity_at IS NOT NULL
           AND (a.last_call_outcome IS NULL OR a.last_call_outcome IN ${NOT_REACHED_OUTCOMES})`,
  not_now: `a.lifecycle_stage = 'prospect' AND a.last_activity_at IS NOT NULL
            AND a.last_call_outcome IS NOT NULL AND a.last_call_outcome NOT IN ${NOT_REACHED_OUTCOMES}`,
  not_interested: "a.lifecycle_stage = 'disqualified'",
  converted: 'a.became_lead_at IS NOT NULL',
};

function buildFilters({ stage, view, ownerId, search, source }) {
  const where = ['a.deleted_at IS NULL'];
  const params = [];
  if (view && VIEWS[view]) {
    where.push(`(${VIEWS[view]})`);
  } else if (stage) {
    where.push('a.lifecycle_stage = ?');
    params.push(stage);
  }
  if (ownerId) {
    where.push('a.owner_id = ?');
    params.push(ownerId);
  }
  if (source) {
    where.push('a.source = ?');
    params.push(source);
  }
  if (search) {
    where.push('(a.name LIKE ? OR a.domain LIKE ? OR a.city LIKE ? OR a.industry LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  return { whereSql: where.join(' AND '), params };
}

async function list({ stage, view, ownerId, search, source, limit, offset }) {
  const { whereSql, params } = buildFilters({ stage, view, ownerId, search, source });
  const order = view === 'not_interested' ? 'a.disqualified_at DESC' : view === 'converted' ? 'a.became_lead_at DESC' : 'a.updated_at DESC';

  const [rows] = await pool.query(
    `SELECT a.*, u.name AS owner_name, du.name AS disqualified_by_name,
            pc.id AS contact_id, pc.name AS contact_name, pc.title AS contact_title, pc.phone AS contact_phone, pc.do_not_call AS contact_do_not_call,
            (SELECT COUNT(*) FROM activities ac WHERE ac.account_id = a.id AND ac.deleted_at IS NULL
               AND ac.type = 'call') AS call_count,
            (SELECT ac.id FROM activities ac WHERE ac.account_id = a.id AND ac.deleted_at IS NULL
               AND ac.type = 'call' ORDER BY ac.occurred_at DESC, ac.id DESC LIMIT 1) AS last_call_id,
            (SELECT COUNT(*) FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL) AS contact_count,
            (SELECT COUNT(*) FROM deals d WHERE d.account_id = a.id AND d.deleted_at IS NULL
               AND d.stage NOT IN ('won','lost')) AS open_deal_count,
            -- earliest of: the account's own follow-up and any open deal's follow-up
            NULLIF(LEAST(
              COALESCE(a.next_follow_up_at, '9999-12-31'),
              COALESCE((SELECT MIN(d.next_follow_up_at) FROM deals d WHERE d.account_id = a.id
                        AND d.deleted_at IS NULL AND d.stage NOT IN ('won','lost')), '9999-12-31')
            ), '9999-12-31') AS next_due_at
     FROM accounts a
     LEFT JOIN users u ON u.id = a.owner_id
     LEFT JOIN users du ON du.id = a.disqualified_by
     -- main contact person: primary first, else the oldest
     LEFT JOIN contacts pc ON pc.id = (
       SELECT c.id FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
       ORDER BY c.is_primary DESC, c.id LIMIT 1)
     WHERE ${whereSql}
     ORDER BY ${order}
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM accounts a WHERE ${whereSql}`,
    params
  );

  return { rows, total };
}

/** Counts for the prospect status tabs. */
async function prospectCounts({ ownerId }) {
  const owner = ownerId ? 'AND a.owner_id = ?' : '';
  const [[row]] = await pool.query(
    `SELECT ${Object.entries(VIEWS)
      .map(([key, cond]) => `COALESCE(SUM(${cond.replace(/\s+/g, ' ')}), 0) AS ${key}`)
      .join(', ')}
     FROM accounts a WHERE a.deleted_at IS NULL ${owner}`,
    ownerId ? [ownerId] : []
  );
  return row;
}

async function countByStage() {
  const [rows] = await pool.query(
    `SELECT lifecycle_stage AS stage, COUNT(*) AS count
     FROM accounts WHERE deleted_at IS NULL GROUP BY lifecycle_stage`
  );
  return rows;
}

async function findById(id, db = pool) {
  const [rows] = await db.query(
    `SELECT a.*, u.name AS owner_name, du.name AS disqualified_by_name
     FROM accounts a
     LEFT JOIN users u ON u.id = a.owner_id
     LEFT JOIN users du ON du.id = a.disqualified_by
     WHERE a.id = ? AND a.deleted_at IS NULL`,
    [id]
  );
  return rows[0] || null;
}

/** Includes soft-deleted rows, so imports don't re-create something that was deleted on purpose. */
async function findByApolloId(apolloId, db = pool) {
  const [rows] = await db.query('SELECT * FROM accounts WHERE apollo_id = ?', [apolloId]);
  return rows[0] || null;
}

async function findByDomain(domain, db = pool) {
  const [rows] = await db.query('SELECT * FROM accounts WHERE domain = ? ORDER BY id LIMIT 1', [domain]);
  return rows[0] || null;
}

async function findByName(name, db = pool) {
  const [rows] = await db.query('SELECT * FROM accounts WHERE name = ? ORDER BY id LIMIT 1', [name]);
  return rows[0] || null;
}

async function create(data, db = pool) {
  const { clause, values } = buildSet(data);
  const [result] = await db.query(`INSERT INTO accounts SET ${clause}`, values);
  if (data.lifecycle_stage === 'lead' || data.lifecycle_stage === 'customer') {
    await db.query('UPDATE accounts SET became_lead_at = NOW() WHERE id = ?', [result.insertId]);
  }
  return result.insertId;
}

async function update(id, fields, db = pool) {
  if (Object.keys(fields).length === 0) return;
  const { clause, values } = buildSet(fields);
  await db.query(`UPDATE accounts SET ${clause} WHERE id = ?`, [...values, id]);
}

async function softDelete(id, db = pool) {
  await db.query('UPDATE accounts SET deleted_at = NOW() WHERE id = ?', [id]);
}

async function addStageHistory({ accountId, fromStage, toStage, changedBy }, db = pool) {
  await db.query(
    'INSERT INTO account_stage_history (account_id, from_stage, to_stage, changed_by) VALUES (?, ?, ?, ?)',
    [accountId, fromStage, toStage, changedBy]
  );
}

async function getStageHistory(accountId) {
  const [rows] = await pool.query(
    `SELECT h.*, u.name AS changed_by_name
     FROM account_stage_history h LEFT JOIN users u ON u.id = h.changed_by
     WHERE h.account_id = ? ORDER BY h.id DESC`,
    [accountId]
  );
  return rows;
}

/**
 * Moves an account to a new lifecycle stage and records history.
 * Sets became_lead_at the first time it reaches lead or customer.
 */
async function changeStage({ account, toStage, changedBy, reason = null }, db = pool) {
  if (account.lifecycle_stage === toStage) return false;
  await db.query(
    `UPDATE accounts
     SET lifecycle_stage = ?,
         became_lead_at = IF(became_lead_at IS NULL AND ? IN ('lead','customer'), NOW(), became_lead_at)
     WHERE id = ?`,
    [toStage, toStage, account.id]
  );
  // Remember who marked it "not interested", when and why (cleared if it is reopened).
  if (toStage === 'disqualified') {
    await db.query(
      'UPDATE accounts SET disqualified_reason = ?, disqualified_by = ?, disqualified_at = NOW() WHERE id = ?',
      [reason ? String(reason).slice(0, 255) : null, changedBy, account.id]
    );
  } else if (account.lifecycle_stage === 'disqualified') {
    await db.query(
      'UPDATE accounts SET disqualified_reason = NULL, disqualified_by = NULL, disqualified_at = NULL WHERE id = ?',
      [account.id]
    );
  }
  await addStageHistory(
    { accountId: account.id, fromStage: account.lifecycle_stage, toStage, changedBy },
    db
  );
  return true;
}

async function addOwnershipHistory({ entityType, entityId, fromUserId, toUserId, reason, changedBy }, db = pool) {
  await db.query(
    `INSERT INTO ownership_history (entity_type, entity_id, from_user_id, to_user_id, reason, changed_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [entityType, entityId, fromUserId, toUserId, reason || null, changedBy]
  );
}

async function getOwnershipHistory(accountId) {
  const [rows] = await pool.query(
    `SELECT h.*, f.name AS from_user_name, t.name AS to_user_name, c.name AS changed_by_name
     FROM ownership_history h
     LEFT JOIN users f ON f.id = h.from_user_id
     LEFT JOIN users t ON t.id = h.to_user_id
     LEFT JOIN users c ON c.id = h.changed_by
     WHERE h.entity_type = 'account' AND h.entity_id = ?
     ORDER BY h.id DESC`,
    [accountId]
  );
  return rows;
}

/** Save qualification answers (already cleaned) with the recalculated score. */
async function updateQualification(id, fields, score, db = pool) {
  const { clause, values } = buildSet({ ...fields, qual_score: score });
  await db.query(`UPDATE accounts SET ${clause}, qual_updated_at = NOW() WHERE id = ?`, [...values, id]);
}

/** After a call/meeting/message: keep first_contacted_at and last_activity_at correct. */
async function recordContact(accountId, occurredAt, db = pool) {
  await db.query(
    `UPDATE accounts
     SET first_contacted_at = IF(first_contacted_at IS NULL OR first_contacted_at > ?, ?, first_contacted_at),
         last_activity_at   = IF(last_activity_at IS NULL OR last_activity_at < ?, ?, last_activity_at)
     WHERE id = ?`,
    [occurredAt, occurredAt, occurredAt, occurredAt, accountId]
  );
}

async function listIdsByOwner(ownerId, db = pool) {
  const [rows] = await db.query('SELECT id FROM accounts WHERE owner_id = ? AND deleted_at IS NULL', [ownerId]);
  return rows.map((r) => r.id);
}

module.exports = {
  EDITABLE_FIELDS,
  list,
  prospectCounts,
  countByStage,
  findById,
  findByApolloId,
  findByDomain,
  findByName,
  create,
  update,
  softDelete,
  addStageHistory,
  getStageHistory,
  changeStage,
  addOwnershipHistory,
  getOwnershipHistory,
  recordContact,
  updateQualification,
  listIdsByOwner,
};
