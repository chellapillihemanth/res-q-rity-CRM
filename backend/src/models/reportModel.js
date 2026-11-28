// Read-only reporting queries for the dashboard.
// Every function takes { from, to } as 'YYYY-MM-DD' (inclusive) and an optional ownerId.
const { pool } = require('../config/db');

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

module.exports = {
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
