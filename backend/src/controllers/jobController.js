// Admin: trigger background jobs manually (handy for testing) and see what was sent.
const { runRenewalJob } = require('../jobs/renewalJob');
const notificationModel = require('../models/notificationModel');

async function runRenewals(req, res) {
  res.json(await runRenewalJob());
}

async function notifications(req, res) {
  res.json(await notificationModel.listRecent(100));
}

module.exports = { runRenewals, notifications };
