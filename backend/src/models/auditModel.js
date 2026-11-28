// SQL for the audit log: who changed what, from what, to what.
const { pool } = require('../config/db');

/** For updates, keep only the fields that actually changed. */
function diff(before, after) {
  if (!before || !after) return { before, after };
  const b = {};
  const a = {};
  for (const key of Object.keys(after)) {
    if (String(before[key] ?? '') !== String(after[key] ?? '')) {
      b[key] = before[key] ?? null;
      a[key] = after[key] ?? null;
    }
  }
  return { before: b, after: a };
}

async function log({ actorId, entity, entityId, action, before = null, after = null }, db = pool) {
  const changes = action === 'update' ? diff(before, after) : { before, after };
  if (action === 'update' && Object.keys(changes.after).length === 0) return; // nothing changed

  await db.query(
    `INSERT INTO audit_log (actor_id, entity, entity_id, action, before_data, after_data)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      actorId || null,
      entity,
      entityId,
      action,
      changes.before ? JSON.stringify(changes.before) : null,
      changes.after ? JSON.stringify(changes.after) : null,
    ]
  );
}

async function listForEntity(entity, entityId, limit = 200) {
  const [rows] = await pool.query(
    `SELECT l.id, l.entity, l.entity_id, l.action, l.before_data, l.after_data, l.created_at,
            u.name AS actor_name
     FROM audit_log l
     LEFT JOIN users u ON u.id = l.actor_id
     WHERE l.entity = ? AND l.entity_id = ?
     ORDER BY l.id DESC
     LIMIT ?`,
    [entity, entityId, limit]
  );
  return rows;
}

async function listRecent({ actorId, limit = 100 }) {
  const params = [];
  let where = '';
  if (actorId) {
    where = 'WHERE l.actor_id = ?';
    params.push(actorId);
  }
  params.push(limit);
  const [rows] = await pool.query(
    `SELECT l.id, l.entity, l.entity_id, l.action, l.after_data, l.created_at, u.name AS actor_name
     FROM audit_log l
     LEFT JOIN users u ON u.id = l.actor_id
     ${where}
     ORDER BY l.id DESC
     LIMIT ?`,
    params
  );
  return rows;
}

module.exports = { log, listForEntity, listRecent };
