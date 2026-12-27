// Entry point: starts the HTTP server and the scheduled jobs.
const app = require('./src/app');
const env = require('./src/config/env');
const { pool } = require('./src/config/db');
const { startScheduler } = require('./src/jobs/scheduler');

async function start() {
  // Fail fast if the database is not reachable.
  await pool.query('SELECT 1');
  console.log(`[db] connected to ${env.db.database}@${env.db.host}`);

  app.listen(env.port, env.host, () => {
    console.log(`[api] listening on http://localhost:${env.port}`);
  });

  startScheduler();
}

start().catch((err) => {
  console.error('[startup] failed:', err.message);
  process.exit(1);
});
