// Logging calls / meetings / emails / notes.
//
// Rules (this is the accountability core):
//  - "What was discussed" is mandatory.
//  - Calls and meetings need an outcome.
//  - Every activity sets the NEXT follow-up date, or explicitly says "no follow-up needed".
//    The date goes on the deal (if linked to an open deal) or on the account.
//  - A prospect with outcome "interested" / "meeting scheduled" becomes a lead automatically.
const { withTransaction } = require('../config/db');
const {
  ACTIVITY_TYPES,
  ACTIVITY_DIRECTIONS,
  ACTIVITY_OUTCOMES,
  OUTCOME_REQUIRED_TYPES,
  PROMOTE_TO_LEAD_OUTCOMES,
  CLOSED_DEAL_STAGES,
} = require('../config/constants');
const activityModel = require('../models/activityModel');
const accountModel = require('../models/accountModel');
const contactModel = require('../models/contactModel');
const dealModel = require('../models/dealModel');
const auditModel = require('../models/auditModel');
const { isAdmin, assertCanEdit } = require('../middlewares/auth');
const { requireFields, requireOneOf, toId, isDateString, todayIST } = require('../utils/helpers');
const AppError = require('../utils/AppError');

/** 'YYYY-MM-DDTHH:MM' (from <input type="datetime-local">) -> 'YYYY-MM-DD HH:MM:00' */
function normalizeDateTime(value) {
  if (!value) return null;
  const s = String(value).replace('T', ' ');
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)) {
    throw new AppError(400, 'occurred_at must look like YYYY-MM-DD HH:MM');
  }
  return s.length === 16 ? `${s}:00` : s;
}

function minutesToSeconds(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 600) throw new AppError(400, 'Duration must be between 0 and 600 minutes');
  return Math.round(n * 60);
}

function validateCommon(body, type) {
  requireOneOf(type, ACTIVITY_TYPES, 'type');
  requireOneOf(body.direction || undefined, ACTIVITY_DIRECTIONS, 'direction');
  requireOneOf(body.outcome || undefined, ACTIVITY_OUTCOMES, 'outcome');
  if (OUTCOME_REQUIRED_TYPES.includes(type) && !body.outcome) {
    throw new AppError(400, `Choose the ${type} outcome`);
  }
  const notes = String(body.notes || '').trim();
  if (notes.length < 3) throw new AppError(400, 'Write what was discussed');
  return notes;
}

async function list(req, res) {
  const rows = await activityModel.list({
    accountId: req.query.account_id ? toId(req.query.account_id) : null,
    dealId: req.query.deal_id ? toId(req.query.deal_id) : null,
    userId: req.query.user_id === 'me' ? req.user.id : req.query.user_id ? toId(req.query.user_id) : null,
    type: req.query.type,
    from: isDateString(req.query.from) ? req.query.from : null,
    to: isDateString(req.query.to) ? req.query.to : null,
    limit: Math.min(500, parseInt(req.query.limit, 10) || 100),
  });
  res.json(rows);
}

async function create(req, res) {
  requireFields(req.body, ['account_id', 'type', 'notes']);
  const accountId = toId(req.body.account_id, 'account_id');
  const type = req.body.type;
  const notes = validateCommon(req.body, type);

  const account = await accountModel.findById(accountId);
  if (!account) throw new AppError(404, 'Account not found');
  if (account.owner_id) assertCanEdit(req.user, account, 'account');

  // When did it happen (default: now). Not allowed in the future.
  const occurredAt = normalizeDateTime(req.body.occurred_at);
  if (occurredAt && (await activityModel.isInFuture(occurredAt))) {
    throw new AppError(400, 'An activity cannot be in the future. Use the follow-up date for planned calls.');
  }

  // Linked contact / deal must belong to this account.
  let contactId = null;
  if (req.body.contact_id) {
    const contact = await contactModel.findById(toId(req.body.contact_id, 'contact_id'));
    if (!contact || contact.account_id !== accountId) throw new AppError(400, 'Contact must belong to this account');
    contactId = contact.id;
  }
  let deal = null;
  if (req.body.deal_id) {
    deal = await dealModel.findById(toId(req.body.deal_id, 'deal_id'));
    if (!deal || deal.account_id !== accountId) throw new AppError(400, 'Deal must belong to this account');
  }

  // Next step is mandatory: a date, or an explicit "no follow-up needed".
  const nextFollowUp = req.body.next_follow_up_at || null;
  const noFollowUp = req.body.no_follow_up === true || req.body.no_follow_up === 'true';
  if (nextFollowUp) {
    if (!isDateString(nextFollowUp)) throw new AppError(400, 'next_follow_up_at must be YYYY-MM-DD');
    if (nextFollowUp < todayIST()) throw new AppError(400, 'Next follow-up cannot be in the past');
  } else if (!noFollowUp) {
    throw new AppError(400, 'Set the next follow-up date, or tick "No follow-up needed"');
  }

  const openDeal = deal && !CLOSED_DEAL_STAGES.includes(deal.stage) ? deal : null;

  const id = await withTransaction(async (conn) => {
    const record = {
      account_id: accountId,
      deal_id: deal ? deal.id : null,
      contact_id: contactId,
      user_id: req.user.id,
      type,
      direction: req.body.direction || (type === 'call' ? 'outbound' : null),
      outcome: req.body.outcome || null,
      notes,
      occurred_at: occurredAt,
      duration_seconds: minutesToSeconds(req.body.duration_minutes),
      next_follow_up_at: nextFollowUp,
    };
    const newId = await activityModel.create(record, conn);
    const saved = await activityModel.findById(newId, conn);

    // Notes are internal; everything else counts as contacting the account.
    if (type !== 'note') await accountModel.recordContact(accountId, saved.occurred_at, conn);

    // Put the follow-up where it belongs.
    if (openDeal) {
      const dealFields = { next_follow_up_at: nextFollowUp };
      if (type === 'call' && !openDeal.first_call_at) dealFields.first_call_at = saved.occurred_at.slice(0, 10);
      await dealModel.update(openDeal.id, dealFields, conn);
    } else {
      await accountModel.update(accountId, { next_follow_up_at: nextFollowUp }, conn);
    }

    // Positive outcome on a prospect -> it's a lead now.
    if (account.lifecycle_stage === 'prospect' && PROMOTE_TO_LEAD_OUTCOMES.includes(record.outcome)) {
      await accountModel.changeStage({ account, toStage: 'lead', changedBy: req.user.id }, conn);
    }

    await auditModel.log({ actorId: req.user.id, entity: 'activity', entityId: newId, action: 'create', after: record }, conn);
    return newId;
  });

  res.status(201).json(await activityModel.findById(id));
}

/** The author can correct their own activity on the same day; admins can edit any. */
async function update(req, res) {
  const id = toId(req.params.id);
  const before = await activityModel.findById(id);
  if (!before) throw new AppError(404, 'Activity not found');

  const isAuthor = before.user_id === req.user.id;
  const sameDay = String(before.created_at).slice(0, 10) === todayIST();
  if (!isAdmin(req.user) && !(isAuthor && sameDay)) {
    throw new AppError(403, 'You can only edit your own activities on the day you logged them');
  }

  const type = req.body.type || before.type;
  const merged = { ...before, ...req.body, type };
  const notes = validateCommon(merged, type);

  const fields = { type, notes };
  if (req.body.direction !== undefined) fields.direction = req.body.direction || null;
  if (req.body.outcome !== undefined) fields.outcome = req.body.outcome || null;
  if (req.body.duration_minutes !== undefined) fields.duration_seconds = minutesToSeconds(req.body.duration_minutes);
  if (req.body.contact_id !== undefined) {
    if (req.body.contact_id) {
      const contact = await contactModel.findById(toId(req.body.contact_id, 'contact_id'));
      if (!contact || contact.account_id !== before.account_id) throw new AppError(400, 'Contact must belong to this account');
      fields.contact_id = contact.id;
    } else {
      fields.contact_id = null;
    }
  }

  await withTransaction(async (conn) => {
    await activityModel.update(id, fields, conn);
    await auditModel.log({ actorId: req.user.id, entity: 'activity', entityId: id, action: 'update', before, after: fields }, conn);
  });
  res.json(await activityModel.findById(id));
}

async function remove(req, res) {
  const id = toId(req.params.id);
  const activity = await activityModel.findById(id);
  if (!activity) throw new AppError(404, 'Activity not found');
  await activityModel.softDelete(id);
  await auditModel.log({ actorId: req.user.id, entity: 'activity', entityId: id, action: 'delete', before: activity });
  res.json({ ok: true });
}

module.exports = { list, create, update, remove };
