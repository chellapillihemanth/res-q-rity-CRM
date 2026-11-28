// Read-only reporting queries for the dashboard.
// Every function takes { from, to } as 'YYYY-MM-DD' (inclusive) and an optional ownerId.
const { pool } = require('../config/db');
const { CONNECTED_OUTCOMES } = require('../config/constants');

// "x is inside the date range" for DATETIME columns, inclusive of the whole `to` day.
const inRange = (col) => `${col} >= ? AND ${col} < DATE_ADD(?, INTERVAL 1 DAY)`;

function ownerFilter(column, ownerId) {
  return ownerId ? { sql: ` AND ${column} = ?`, params: [ownerId] } : { sql: '', params: [] };
}

/** Booked revenue = sum of final value of deals WON in the range, split by deal type. */
async function revenueByType({ from, to, ownerId }) {
  const o = ownerFilter('owner_id', ownerId);
  const [rows] = await pool.query(
    `SELECT deal_type, COUNT(*) AS deals, COALESCE(SUM(final_value_inr), 0) AS revenue
     FROM deals
     WHERE deleted_at IS NULL AND stage = 'won' AND ${inRange('won_at')} ${o.sql}
     GROUP BY deal_type`,
    [from, to, ...o.params]
  );
  return rows;
}

async function revenueByMonth({ from, to, ownerId }) {
  const o = ownerFilter('owner_id', ownerId);
  const [rows] = await pool.query(
    `SELECT DATE_FORMAT(won_at, '%Y-%m') AS month,
            COUNT(*) AS deals,
            COALESCE(SUM(final_value_inr), 0) AS revenue,
            COALESCE(SUM(CASE WHEN deal_type = 'renewal' THEN final_value_inr ELSE 0 END), 0) AS renewal_revenue
     FROM deals
     WHERE deleted_at IS NULL AND stage = 'won' AND ${inRange('won_at')} ${o.sql}
     GROUP BY month ORDER BY month`,
    [from, to, ...o.params]
  );
  return rows;
}

/** Per salesperson: won, lost, revenue in range + current open pipeline. */
async function performanceByUser({ from, to, ownerId }) {
  const o = ownerFilter('u.id', ownerId);
  const [rows] = await pool.query(
    `SELECT u.id AS user_id, u.name, u.role, u.is_active,
            COALESCE(SUM(d.stage = 'won' AND ${inRange('d.won_at')}), 0) AS won_count,
            COALESCE(SUM(d.stage = 'lost' AND ${inRange('d.lost_at')}), 0) AS lost_count,
            COALESCE(SUM(CASE WHEN d.stage = 'won' AND ${inRange('d.won_at')} THEN d.final_value_inr ELSE 0 END), 0) AS revenue,
            COALESCE(SUM(d.stage NOT IN ('won','lost')), 0) AS open_count
     FROM users u
     LEFT JOIN deals d ON d.owner_id = u.id AND d.deleted_at IS NULL
     WHERE 1 = 1 ${o.sql}
     GROUP BY u.id, u.name, u.role, u.is_active
     ORDER BY revenue DESC, u.name`,
    [from, to, from, to, from, to, ...o.params]
  );
  return rows;
}

/**
 * Open pipeline by stage (not date-filtered: it is "what is open right now").
 * value = midpoint of expected min/max.
 */
async function pipelineByStage({ ownerId }) {
  const o = ownerFilter('owner_id', ownerId);
  const [rows] = await pool.query(
    `SELECT stage, COUNT(*) AS deals,
            COALESCE(SUM((COALESCE(expected_min_inr, expected_max_inr, 0)
                        + COALESCE(expected_max_inr, expected_min_inr, 0)) / 2), 0) AS value
     FROM deals
     WHERE deleted_at IS NULL AND stage NOT IN ('won','lost') ${o.sql}
     GROUP BY stage`,
    o.params
  );
  return rows;
}

/**
 * Cohort conversion: of the accounts CREATED in the range (all start as prospects),
 * how many have ever become a lead, and how many became customers.
 */
async function conversion({ from, to, ownerId }) {
  const o = ownerFilter('owner_id', ownerId);
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS accounts_created,
            COALESCE(SUM(became_lead_at IS NOT NULL), 0) AS became_lead,
            COALESCE(SUM(lifecycle_stage = 'customer'), 0) AS became_customer
     FROM accounts
     WHERE deleted_at IS NULL AND ${inRange('created_at')} ${o.sql}`,
    [from, to, ...o.params]
  );
  return row;
}

async function winLoss({ from, to, ownerId }) {
  const o = ownerFilter('owner_id', ownerId);
  const [[row]] = await pool.query(
    `SELECT COALESCE(SUM(stage = 'won' AND ${inRange('won_at')}), 0) AS won,
            COALESCE(SUM(stage = 'lost' AND ${inRange('lost_at')}), 0) AS lost,
            AVG(CASE WHEN stage = 'won' AND ${inRange('won_at')} THEN final_value_inr END) AS avg_deal_size
     FROM deals WHERE deleted_at IS NULL ${o.sql}`,
    [from, to, from, to, from, to, ...o.params]
  );
  return row;
}

async function topLostReasons({ from, to, ownerId }) {
  const o = ownerFilter('owner_id', ownerId);
  const [rows] = await pool.query(
    `SELECT COALESCE(lost_reason, 'Not specified') AS reason, COUNT(*) AS count
     FROM deals
     WHERE deleted_at IS NULL AND stage = 'lost' AND ${inRange('lost_at')} ${o.sql}
     GROUP BY reason ORDER BY count DESC LIMIT 5`,
    [from, to, ...o.params]
  );
  return rows;
}

async function upcomingRenewals({ days = 90, ownerId }) {
  const o = ownerFilter('a.owner_id', ownerId);
  const [rows] = await pool.query(
    `SELECT s.id, s.next_renewal_date, s.value_inr,
            DATEDIFF(s.next_renewal_date, CURDATE()) AS days_to_renewal,
            a.id AS account_id, a.name AS account_name, p.name AS product_name, oe.name AS oem_name
     FROM subscriptions s
     JOIN accounts a ON a.id = s.account_id
     JOIN products p ON p.id = s.product_id
     JOIN oems oe ON oe.id = p.oem_id
     WHERE s.deleted_at IS NULL AND a.deleted_at IS NULL AND s.status = 'active'
       AND s.next_renewal_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY) ${o.sql}
     ORDER BY s.next_renewal_date`,
    [days, ...o.params]
  );
  return rows;
}

async function followUpsDue({ ownerId }) {
  const o = ownerFilter('owner_id', ownerId);
  const [[row]] = await pool.query(
    `SELECT COALESCE(SUM(next_follow_up_at < CURDATE()), 0) AS overdue,
            COALESCE(SUM(next_follow_up_at = CURDATE()), 0) AS today,
            COALESCE(SUM(next_follow_up_at IS NULL), 0) AS missing
     FROM deals
     WHERE deleted_at IS NULL AND stage NOT IN ('won','lost') ${o.sql}`,
    o.params
  );
  return row;
}

async function accountsByStage({ ownerId }) {
  const o = ownerFilter('owner_id', ownerId);
  const [rows] = await pool.query(
    `SELECT lifecycle_stage AS stage, COUNT(*) AS count
     FROM accounts WHERE deleted_at IS NULL ${o.sql} GROUP BY lifecycle_stage`,
    o.params
  );
  return rows;
}

// ---- Activity reporting (Phase 2) ----

const CONNECTED_SQL = CONNECTED_OUTCOMES.map((o) => `'${o}'`).join(',');

/** Totals of logged activities in a range (ownerId = the person who logged them). */
async function activityTotals({ from, to, ownerId }) {
  const o = ownerFilter('user_id', ownerId);
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(type = 'call'), 0) AS calls,
            COALESCE(SUM(type = 'call' AND outcome IN (${CONNECTED_SQL})), 0) AS connected_calls,
            COALESCE(SUM(type = 'meeting'), 0) AS meetings,
            COALESCE(SUM(CASE WHEN type = 'call' THEN duration_seconds ELSE 0 END), 0) AS talk_seconds
     FROM activities
     WHERE deleted_at IS NULL AND ${inRange('occurred_at')} ${o.sql}`,
    [from, to, ...o.params]
  );
  return row;
}

/**
 * Per person, for a date range: what they actually did.
 * Each subquery has exactly one date range, so params are [from, to] repeated per subquery.
 */
async function activityByUser({ from, to, userId }) {
  const act = (extra) =>
    `(SELECT COUNT(*) FROM activities ac WHERE ac.user_id = u.id AND ac.deleted_at IS NULL
      AND ${inRange('ac.occurred_at')} ${extra})`;

  const columns = [
    [act(''), 'activities'],
    [act("AND ac.type = 'call'"), 'calls'],
    [act(`AND ac.type = 'call' AND ac.outcome IN (${CONNECTED_SQL})`), 'connected_calls'],
    [act("AND ac.type = 'meeting'"), 'meetings'],
    [
      `(SELECT COALESCE(SUM(ac.duration_seconds), 0) FROM activities ac WHERE ac.user_id = u.id
        AND ac.deleted_at IS NULL AND ac.type = 'call' AND ${inRange('ac.occurred_at')})`,
      'talk_seconds',
    ],
    [
      `(SELECT COUNT(*) FROM accounts x WHERE x.created_by = u.id AND x.deleted_at IS NULL
        AND ${inRange('x.created_at')})`,
      'accounts_added',
    ],
    [
      `(SELECT COUNT(*) FROM account_stage_history h WHERE h.changed_by = u.id AND h.from_stage IS NOT NULL
        AND h.to_stage = 'lead' AND ${inRange('h.changed_at')})`,
      'leads_converted',
    ],
    [
      `(SELECT COUNT(*) FROM deals d WHERE d.created_by = u.id AND d.deleted_at IS NULL
        AND ${inRange('d.created_at')})`,
      'deals_created',
    ],
    [
      `(SELECT COUNT(*) FROM deal_stage_history h WHERE h.changed_by = u.id AND h.from_stage IS NOT NULL
        AND ${inRange('h.changed_at')})`,
      'stage_moves',
    ],
    [
      `(SELECT COALESCE(SUM(TIMESTAMPDIFF(MINUTE, s.login_at, COALESCE(s.logout_at, s.last_seen_at))), 0)
        FROM user_sessions s WHERE s.user_id = u.id AND ${inRange('s.login_at')})`,
      'minutes_online',
    ],
  ];

  const params = columns.flatMap(() => [from, to]);
  let where = '';
  if (userId) {
    where = 'WHERE u.id = ?';
    params.push(userId);
  }

  const [rows] = await pool.query(
    `SELECT u.id AS user_id, u.name, u.email, u.role, u.is_active,
            ${columns.map(([sql, alias]) => `${sql} AS ${alias}`).join(',\n            ')}
     FROM users u
     ${where}
     ORDER BY u.is_active DESC, u.name`,
    params
  );
  return rows;
}

/** Admin review queue: recent "not interested" decisions and calls nobody has reviewed. */
async function reviewQueue({ days = 7 } = {}) {
  const [[row]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM accounts WHERE deleted_at IS NULL AND lifecycle_stage = 'disqualified'
          AND disqualified_at >= NOW() - INTERVAL ? DAY) AS not_interested,
       (SELECT COUNT(*) FROM activities WHERE deleted_at IS NULL AND type = 'call'
          AND review_status IS NULL AND occurred_at >= NOW() - INTERVAL ? DAY) AS unreviewed_calls`,
    [days, days]
  );
  return { days, ...row };
}

module.exports = {
  reviewQueue,
  activityTotals,
  activityByUser,
  revenueByType,
  revenueByMonth,
  performanceByUser,
  pipelineByStage,
  conversion,
  winLoss,
  topLostReasons,
  upcomingRenewals,
  followUpsDue,
  accountsByStage,
};
