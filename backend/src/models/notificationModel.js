// Idempotency for automated emails/actions.
// claim() inserts a unique key; if the key already exists we know it was already done.
const { pool } = require('../config/db');

/** Returns true if this key is new (go ahead and send), false if already sent. */
async function claim({ key, type, sentTo = null, payload = null }) {
  const [result] = await pool.query(
    'INSERT IGNORE INTO notification_log (notif_key, type, sent_to, payload) VALUES (?, ?, ?, ?)',
    [key, type, sentTo, payload ? JSON.stringify(payload) : null]
  );
  return result.affectedRows === 1;
}

/** Undo a claim (e.g. the email failed) so the next job run retries it. */
async function release(key) {
  await pool.query('DELETE FROM notification_log WHERE notif_key = ?', [key]);
}

async function listRecent(limit = 100) {
  const [rows] = await pool.query('SELECT * FROM notification_log ORDER BY id DESC LIMIT ?', [limit]);
  return rows;
}

module.exports = { claim, release, listRecent };
