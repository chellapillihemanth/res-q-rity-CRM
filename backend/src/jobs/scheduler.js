// Registers cron jobs. Times are Indian Standard Time.
const cron = require('node-cron');
const env = require('../config/env');
const { runRenewalJob } = require('./renewalJob');

function safeRun(name, fn) {
  return async () => {
    try {
      await fn();
    } catch (err) {
      console.error(`[job:${name}] failed:`, err);
    }
  };
}

function startScheduler() {
  // Every day at 09:00 IST
  cron.schedule('0 9 * * *', safeRun('renewals', runRenewalJob), { timezone: env.timezone });

  // Also run shortly after startup, so a day is never missed if the server was down at 9.
  // (Jobs are idempotent, so this never sends duplicates.)
  setTimeout(safeRun('renewals', runRenewalJob), 15 * 1000);

  console.log('[jobs] scheduler started (renewals daily 09:00 IST)');
}

module.exports = { startScheduler };
