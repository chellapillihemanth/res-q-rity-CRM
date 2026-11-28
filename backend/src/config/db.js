// MySQL connection pool + a small transaction helper.
const mysql = require('mysql2/promise');
const env = require('./env');

const pool = mysql.createPool({
  ...env.db,
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true, // SUM()/AVG() come back as numbers, not strings
  supportBigNumbers: true,
  dateStrings: true, // DATE/DATETIME come back as 'YYYY-MM-DD[ HH:MM:SS]' (no timezone shifting)
});

// Every connection works in Indian time so NOW() / CURDATE() match the business day.
pool.pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+05:30'");
});

/**
 * Runs `fn(conn)` inside a transaction. Commits if it succeeds, rolls back if it throws.
 * Usage:
 *   await withTransaction(async (conn) => { await model.create(data, conn); ... });
 */
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { pool, withTransaction };
