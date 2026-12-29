// SQL for activities: calls, meetings, emails, WhatsApp messages and notes.
const { pool } = require('../config/db');
const { buildSet } = require('../utils/helpers');

const EDITABLE_FIELDS = ['type', 'direction', 'outcome', 'notes', 'duration_seconds', 'contact_id'];

// Activities joined with who/what, plus the telephony record (recording, AI) when the call went through Plivo.
const selectSql = (withTranscript = false) => `
  SELECT ac.*,
         u.name AS user_name,
         ru.name AS reviewer_name,
         a.name AS account_name, a.lifecycle_stage AS account_stage,
         c.name AS contact_name, c.phone AS contact_phone, c.title AS contact_title,
         d.title AS deal_title,
         tc.id AS call_record_id, tc.status AS call_status, 
         IF(tc.recording_url IS NULL AND tc.recording_path IS NULL, NULL, CONCAT('/api/calls/', tc.id, '/recording')) AS recording_url,
        
         tc.ai_status, tc.ai_summary${withTranscript ? ', tc.transcript' : ''}
  FROM activities ac
  JOIN accounts a ON a.id = ac.account_id
  LEFT JOIN users u ON u.id = ac.user_id
  LEFT JOIN users ru ON ru.id = ac.reviewed_by
  LEFT JOIN contacts c ON c.id = ac.contact_id
  LEFT JOIN deals d ON d.id = ac.deal_id
  LEFT JOIN calls tc ON tc.activity_id = ac.id`;
const SELECT_WITH_JOINS = selectSql(false);

/**
 * Filters: accountId, dealId, userId, type, outcome, from/to ('YYYY-MM-DD', inclusive),
 * review: 'unreviewed' | 'good' | 'needs_coaching'. Newest first.
 */
async function list({ accountId, dealId, userId, type, outcome, review, from, to, limit = 100, offset = 0 }) {
  const where = ['ac.deleted_at IS NULL'];
  const params = [];
  if (outcome) {
    where.push('ac.outcome = ?');
    params.push(outcome);
  }
  if (review === 'unreviewed') where.push('ac.review_status IS NULL');
  if (review === 'good' || review === 'needs_coaching') {
    where.push('ac.review_status = ?');
    params.push(review);
  }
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

async function findById(id, db = pool, { withTranscript = false } = {}) {
  const [rows] = await db.query(`${selectSql(withTranscript)} WHERE ac.id = ? AND ac.deleted_at IS NULL`, [id]);
  return rows[0] || null;
}

async function setReview(id, { status, comment, reviewerId }) {
  await pool.query(
    `UPDATE activities SET review_status = ?, review_comment = ?, reviewed_by = ?,
            reviewed_at = IF(? IS NULL, NULL, NOW())
     WHERE id = ?`,
    [status, comment, status ? reviewerId : null, status, id]
  );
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

module.exports = { EDITABLE_FIELDS, list, findById, setReview, create, update, softDelete, isInFuture };
