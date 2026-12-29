// Registers cron jobs. Times are Indian Standard Time.
const cron = require('node-cron');
const env = require('../config/env');
const { runRenewalJob } = require('./renewalJob');
const { runDailyActivityJob } = require('./dailyActivityJob');
const { copyMissingRecordings } = require('../services/plivoService');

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

  // "No updates today" reminders + admin daily report (default 19:00 Mon-Sat)
  cron.schedule(env.dailyReportCron, safeRun('daily-activity', () => runDailyActivityJob()), { timezone: env.timezone });

  // Every hour: copy call recordings that could not be copied right after the call
  cron.schedule('20 * * * *', safeRun('recordings', copyMissingRecordings), { timezone: env.timezone });

  // Also run renewals shortly after startup, so a day is never missed if the server was down at 9.
  // (Jobs are idempotent, so this never sends duplicates.)
  setTimeout(safeRun('renewals', runRenewalJob), 15 * 1000);

  console.log(`[jobs] scheduler started (renewals daily 09:00 IST, daily activity "${env.dailyReportCron}" IST)`);
}

module.exports = { startScheduler };
