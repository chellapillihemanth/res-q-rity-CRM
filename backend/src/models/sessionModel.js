// SQL for login sessions (clock-in / clock-out / time on platform).
const { pool } = require('../config/db');

async function create({ userId, ip, userAgent }) {
  const [result] = await pool.query(
    'INSERT INTO user_sessions (user_id, ip, user_agent) VALUES (?, ?, ?)',
    [userId, ip || null, (userAgent || '').slice(0, 255)]
  );
  return result.insertId;
}

async function findActiveWithUser(sessionId, userId) {
  const [rows] = await pool.query(
    `SELECT s.id AS session_id, u.id AS user_id, u.name, u.email, u.role, u.is_active
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.user_id = ? AND s.logout_at IS NULL`,
    [sessionId, userId]
  );
  return rows[0] || null;
}

/** Updates last_seen_at at most once per minute to keep writes low. */
async function touch(sessionId) {
  await pool.query(
    `UPDATE user_sessions SET last_seen_at = NOW()
     WHERE id = ? AND last_seen_at < NOW() - INTERVAL 1 MINUTE`,
    [sessionId]
  );
}

async function close(sessionId) {
  await pool.query('UPDATE user_sessions SET logout_at = NOW() WHERE id = ? AND logout_at IS NULL', [
    sessionId,
  ]);
}

async function closeAllForUser(userId, db = pool) {
  await db.query('UPDATE user_sessions SET logout_at = NOW() WHERE user_id = ? AND logout_at IS NULL', [
    userId,
  ]);
}

/**
 * Per user per day: first login, last activity, minutes on platform.
 * A session without logout counts until its last heartbeat (so an open tab overnight doesn't inflate it).
 */
async function dailySummary({ from, to, userId }) {
  const params = [from, to];
  let userFilter = '';
  if (userId) {
    userFilter = 'AND s.user_id = ?';
    params.push(userId);
  }
  const [rows] = await pool.query(
    `SELECT s.user_id, u.name, DATE(s.login_at) AS day,
            MIN(s.login_at) AS first_login,
            MAX(COALESCE(s.logout_at, s.last_seen_at)) AS last_activity,
            SUM(TIMESTAMPDIFF(MINUTE, s.login_at, COALESCE(s.logout_at, s.last_seen_at))) AS minutes,
            COUNT(*) AS sessions
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.login_at >= ? AND s.login_at < DATE_ADD(?, INTERVAL 1 DAY) ${userFilter}
     GROUP BY s.user_id, u.name, DATE(s.login_at)
     ORDER BY day DESC, u.name`,
    params
  );
  return rows;
}

module.exports = { create, findActiveWithUser, touch, close, closeAllForUser, dailySummary };
