// SQL for the calls table: one row per phone call placed through Plivo.
const { pool } = require('../config/db');
const { buildSet } = require('../utils/helpers');

async function create(data) {
  const { clause, values } = buildSet(data);
  const [result] = await pool.query(`INSERT INTO calls SET ${clause}`, values);
  return result.insertId;
}

async function findById(id, db = pool) {
  const [rows] = await db.query('SELECT * FROM calls WHERE id = ?', [id]);
  return rows[0] || null;
}

async function findByRef(ref) {
  const [rows] = await pool.query('SELECT * FROM calls WHERE call_ref = ?', [ref]);
  return rows[0] || null;
}

/**
 * Plivo asks what to do with a new call. Each call_ref works once and only for 2 minutes.
 * (Plivo may repeat its request, so the same provider_call_id is accepted again.)
 */
async function claim(ref, providerCallId) {
  await pool.query(
    `UPDATE calls SET provider_call_id = ?, status = 'ringing', started_at = NOW()
     WHERE call_ref = ? AND provider_call_id IS NULL AND ended_at IS NULL
       AND created_at > NOW() - INTERVAL 2 MINUTE`,
    [providerCallId, ref]
  );
  const [rows] = await pool.query('SELECT * FROM calls WHERE call_ref = ? AND provider_call_id = ?', [ref, providerCallId]);
  return rows[0] || null;
}

async function markAnswered(id) {
  await pool.query(
    `UPDATE calls SET answered_at = COALESCE(answered_at, NOW()), status = IF(ended_at IS NULL, 'in_progress', 'completed')
     WHERE id = ?`,
    [id]
  );
}

/** The call is over. `status` is used only when nobody answered. */
async function finish(id, { status, cause = null }) {
  await pool.query(
    `UPDATE calls
     SET ended_at = COALESCE(ended_at, NOW()),
         status = IF(answered_at IS NULL, ?, 'completed'),
         hangup_cause = COALESCE(?, hangup_cause),
         duration_seconds = IF(answered_at IS NULL, NULL,
                               COALESCE(duration_seconds, TIMESTAMPDIFF(SECOND, answered_at, ended_at)))
     WHERE id = ?`,
    [status, cause, id]
  );
  await copyDurationToActivity(id);
}

/** Exact talk time reported by Plivo. */
async function setDuration(id, seconds) {
  await pool.query('UPDATE calls SET duration_seconds = ? WHERE id = ? AND answered_at IS NOT NULL', [seconds, id]);
  await copyDurationToActivity(id);
}

async function update(id, fields, db = pool) {
  const { clause, values } = buildSet(fields);
  await db.query(`UPDATE calls SET ${clause} WHERE id = ?`, [...values, id]);
}

/** Links a finished call to the result the salesperson saved. False if it already has one. */
async function linkActivity(id, activityId, db = pool) {
  const [result] = await db.query('UPDATE calls SET activity_id = ? WHERE id = ? AND activity_id IS NULL', [activityId, id]);
  return result.affectedRows === 1;
}

/** The real talk time replaces whatever was typed in the form. */
async function copyDurationToActivity(id, db = pool) {
  await db.query(
    `UPDATE activities ac JOIN calls c ON c.activity_id = ac.id
     SET ac.duration_seconds = c.duration_seconds
     WHERE c.id = ? AND c.duration_seconds IS NOT NULL`,
    [id]
  );
}

/** Calls that reached the other phone but have no result saved yet (last 7 days). */
async function withoutResult(userId) {
  const [rows] = await pool.query(
    `SELECT c.id, c.account_id, c.contact_id, c.deal_id, c.status, c.created_at, c.duration_seconds,
            a.name AS account_name, co.name AS contact_name
     FROM calls c
     JOIN accounts a ON a.id = c.account_id AND a.deleted_at IS NULL
     LEFT JOIN contacts co ON co.id = c.contact_id
     WHERE c.user_id = ? AND c.activity_id IS NULL AND c.ended_at IS NOT NULL
       AND (c.answered_at IS NOT NULL OR c.status IN ('no_answer', 'busy'))
       AND c.created_at > NOW() - INTERVAL 7 DAY
     ORDER BY c.id DESC
     LIMIT 50`,
    [userId]
  );
  return rows;
}

/** Recordings that still have to be copied to our own disk. */
async function recordingsToCopy() {
  const [rows] = await pool.query(
    `SELECT * FROM calls
     WHERE recording_url IS NOT NULL AND recording_path IS NULL AND created_at > NOW() - INTERVAL 30 DAY
     ORDER BY id LIMIT 50`
  );
  return rows;
}

module.exports = {
  create, findById, findByRef, claim, markAnswered, finish, setDuration, update,
  linkActivity, copyDurationToActivity, withoutResult, recordingsToCopy,
};
