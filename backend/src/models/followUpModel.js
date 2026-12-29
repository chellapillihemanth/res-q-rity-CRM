// Read-only queries for "what should I do today": follow-ups due and untouched prospects.
const { pool } = require('../config/db');

/**
 * Everything with a follow-up date on or before `until` (usually today):
 *  - open deals (deals.next_follow_up_at)
 *  - accounts without a deal follow-up (accounts.next_follow_up_at)
 * ownerId = null -> whole team.
 */
async function due({ ownerId, until }) {
  const dealOwner = ownerId ? 'AND d.owner_id = ?' : '';
  const accountOwner = ownerId ? 'AND a.owner_id = ?' : '';
  const params = ownerId ? [until, ownerId, until, ownerId] : [until, until];

  const [rows] = await pool.query(
    `SELECT 'deal' AS kind, d.id AS deal_id, d.title AS deal_title, d.stage AS deal_stage,
            a.id AS account_id, a.name AS account_name, a.lifecycle_stage,
            d.next_follow_up_at AS due_date, d.next_step, d.owner_id, u.name AS owner_name, a.last_activity_at,
            (SELECT c.id FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1) AS contact_id,
            (SELECT c.name FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1) AS contact_name,
            (SELECT c.phone FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1) AS contact_phone,
            (SELECT c.do_not_call FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1) AS contact_do_not_call
     FROM deals d
     JOIN accounts a ON a.id = d.account_id
     LEFT JOIN users u ON u.id = d.owner_id
     WHERE d.deleted_at IS NULL AND a.deleted_at IS NULL
       AND d.stage NOT IN ('won','lost')
       AND d.next_follow_up_at <= ? ${dealOwner}
     UNION ALL
     SELECT 'account', NULL, NULL, NULL,
            a.id, a.name, a.lifecycle_stage,
            a.next_follow_up_at, a.next_step, a.owner_id, u.name, a.last_activity_at,
            (SELECT c.id FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1),
            (SELECT c.name FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1),
            (SELECT c.phone FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1),
            (SELECT c.do_not_call FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1)
     FROM accounts a
     LEFT JOIN users u ON u.id = a.owner_id
     WHERE a.deleted_at IS NULL
       AND a.lifecycle_stage IN ('prospect','lead','customer')
       AND a.next_follow_up_at <= ? ${accountOwner}
     ORDER BY due_date ASC, account_name ASC`,
    params
  );
  return rows;
}

/** Prospects and leads nobody has contacted yet (oldest first), plus the total count. */
async function neverContacted({ ownerId, limit = 25 }) {
  const where = [
    'a.deleted_at IS NULL',
    "a.lifecycle_stage IN ('prospect','lead')",
    'a.last_activity_at IS NULL',
  ];
  const params = [];
  if (ownerId) {
    where.push('a.owner_id = ?');
    params.push(ownerId);
  }
  const whereSql = where.join(' AND ');

  const [rows] = await pool.query(
    `SELECT a.id, a.name, a.lifecycle_stage, a.city, a.industry, a.created_at, a.owner_id, u.name AS owner_name,
            (SELECT c.id FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1) AS contact_id,
            (SELECT c.name FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1) AS contact_name,
            (SELECT c.phone FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1) AS contact_phone,
            (SELECT c.do_not_call FROM contacts c WHERE c.account_id = a.id AND c.deleted_at IS NULL
             ORDER BY c.is_primary DESC, c.id LIMIT 1) AS contact_do_not_call
     FROM accounts a
     LEFT JOIN users u ON u.id = a.owner_id
     WHERE ${whereSql}
     ORDER BY a.created_at ASC
     LIMIT ?`,
    [...params, limit]
  );
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM accounts a WHERE ${whereSql}`, params);
  return { rows, total };
}

module.exports = { due, neverContacted };
