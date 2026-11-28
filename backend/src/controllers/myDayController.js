// "My Day": everything a salesperson should do today, in one response.
// Sales users always see their own day. Admin can pass ?owner_id=<id> or ?owner_id=all.
const followUpModel = require('../models/followUpModel');
const activityModel = require('../models/activityModel');
const reportModel = require('../models/reportModel');
const { isAdmin } = require('../middlewares/auth');
const { toId, todayIST } = require('../utils/helpers');

function resolveOwner(req) {
  if (!isAdmin(req.user)) return req.user.id;
  if (req.query.owner_id === 'all') return null;
  return req.query.owner_id ? toId(req.query.owner_id, 'owner_id') : req.user.id;
}

async function getMyDay(req, res) {
  const ownerId = resolveOwner(req);
  const today = todayIST();

  const [followUps, neverContacted, activities, renewals, stats] = await Promise.all([
    followUpModel.due({ ownerId, until: today }),
    followUpModel.neverContacted({ ownerId, limit: 25 }),
    activityModel.list({ userId: ownerId, from: today, to: today, limit: 200 }),
    reportModel.upcomingRenewals({ days: 30, ownerId }),
    reportModel.activityTotals({ from: today, to: today, ownerId }),
  ]);

  res.json({
    date: today,
    owner_id: ownerId,
    stats: {
      ...stats,
      overdue: followUps.filter((f) => String(f.due_date) < today).length,
      due_today: followUps.filter((f) => String(f.due_date) === today).length,
      never_contacted: neverContacted.total,
    },
    follow_ups: followUps,
    never_contacted: neverContacted.rows,
    activities,
    renewals,
  });
}

module.exports = { getMyDay };
