// Dashboard numbers. Sales users only ever see their own numbers; admin sees team or one person.
const { STAGE_PROBABILITY, OPEN_DEAL_STAGES } = require('../config/constants');
const reportModel = require('../models/reportModel');
const sessionModel = require('../models/sessionModel');
const auditModel = require('../models/auditModel');
const { isAdmin } = require('../middlewares/auth');
const { currentFinancialYear, isDateString, toId, todayIST } = require('../utils/helpers');
const AppError = require('../utils/AppError');

function getRange(query) {
  const fy = currentFinancialYear();
  const from = isDateString(query.from) ? query.from : fy.from;
  const to = isDateString(query.to) ? query.to : fy.to;
  if (from > to) throw new AppError(400, '"from" must be before "to"');
  return { from, to };
}

function getScopeOwner(req) {
  if (!isAdmin(req.user)) return req.user.id;
  return req.query.owner_id ? toId(req.query.owner_id, 'owner_id') : null;
}

const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

async function dashboard(req, res) {
  const { from, to } = getRange(req.query);
  const ownerId = getScopeOwner(req);
  const args = { from, to, ownerId };

  const [byType, byMonth, performance, pipelineRows, conversion, winLoss, lostReasons, renewals, followUps, accountsByStage, activity] =
    await Promise.all([
      reportModel.revenueByType(args),
      reportModel.revenueByMonth(args),
      reportModel.performanceByUser(args),
      reportModel.pipelineByStage(args),
      reportModel.conversion(args),
      reportModel.winLoss(args),
      reportModel.topLostReasons(args),
      reportModel.upcomingRenewals({ days: 90, ownerId }),
      reportModel.followUpsDue(args),
      reportModel.accountsByStage(args),
      reportModel.activityTotals(args),
    ]);
  const review = isAdmin(req.user) ? await reportModel.reviewQueue({ days: 7 }) : null;

  // Revenue split
  const revenue = { total: 0, new: 0, renewal: 0, upsell: 0, deals: 0 };
  for (const row of byType) {
    revenue[row.deal_type] = row.revenue;
    revenue.total += row.revenue;
    revenue.deals += row.deals;
  }

  // Pipeline: every open stage present (even with 0), plus weighted value
  const pipelineStages = OPEN_DEAL_STAGES.map((stage) => {
    const row = pipelineRows.find((r) => r.stage === stage) || { deals: 0, value: 0 };
    const value = Math.round(row.value);
    return { stage, deals: row.deals, value, weighted_value: Math.round(value * STAGE_PROBABILITY[stage]) };
  });
  const pipeline = {
    stages: pipelineStages,
    total_deals: pipelineStages.reduce((s, r) => s + r.deals, 0),
    total_value: pipelineStages.reduce((s, r) => s + r.value, 0),
    weighted_value: pipelineStages.reduce((s, r) => s + r.weighted_value, 0),
  };

  res.json({
    range: { from, to },
    scope: { owner_id: ownerId },
    revenue: { ...revenue, by_month: byMonth },
    pipeline,
    conversion: {
      ...conversion,
      prospect_to_lead_rate: pct(conversion.became_lead, conversion.accounts_created),
      lead_to_customer_rate: pct(conversion.became_customer, conversion.became_lead),
    },
    win_loss: {
      won: winLoss.won,
      lost: winLoss.lost,
      win_rate: pct(winLoss.won, winLoss.won + winLoss.lost),
      avg_deal_size: winLoss.avg_deal_size ? Math.round(winLoss.avg_deal_size) : 0,
    },
    lost_reasons: lostReasons,
    performance,
    renewals: {
      items: renewals,
      total_value: renewals.reduce((s, r) => s + (r.value_inr || 0), 0),
    },
    follow_ups: followUps,
    accounts_by_stage: accountsByStage,
    activity,
    review,
  });
}

/** Admin: clock-in / clock-out and time on platform per user per day. */
async function sessions(req, res) {
  const today = todayIST();
  const from = isDateString(req.query.from) ? req.query.from : today;
  const to = isDateString(req.query.to) ? req.query.to : today;
  const userId = req.query.user_id ? toId(req.query.user_id, 'user_id') : null;
  res.json(await sessionModel.dailySummary({ from, to, userId }));
}

/** Admin: what each person did in a date range (default today). */
async function dailyActivity(req, res) {
  const today = todayIST();
  const from = isDateString(req.query.from) ? req.query.from : today;
  const to = isDateString(req.query.to) ? req.query.to : today;
  if (from > to) throw new AppError(400, '"from" must be before "to"');
  const userId = req.query.user_id ? toId(req.query.user_id, 'user_id') : null;
  res.json(await reportModel.activityByUser({ from, to, userId }));
}

/** Admin: recent changes across the CRM. */
async function activityFeed(req, res) {
  const actorId = req.query.user_id ? toId(req.query.user_id, 'user_id') : null;
  res.json(await auditModel.listRecent({ actorId, limit: 100 }));
}

module.exports = { dashboard, sessions, dailyActivity, activityFeed };
