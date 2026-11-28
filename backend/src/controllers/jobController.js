// Admin: trigger background jobs manually (handy for testing) and see what was sent.
const { runRenewalJob } = require('../jobs/renewalJob');
const { runDailyActivityJob } = require('../jobs/dailyActivityJob');
const notificationModel = require('../models/notificationModel');
const { isDateString } = require('../utils/helpers');

async function runRenewals(req, res) {
  res.json(await runRenewalJob());
}

/** Careful: running it sends today's emails, and they won't be sent again at 7 PM. */
async function runDailyReport(req, res) {
  const date = isDateString(req.body?.date) ? req.body.date : undefined;
  res.json(await runDailyActivityJob({ date }));
}

async function notifications(req, res) {
  res.json(await notificationModel.listRecent(100));
}

module.exports = { runRenewals, runDailyReport, notifications };
