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
  OPEN_DEAL_STAGES,
  CLOSED_DEAL_STAGES,
} = require('../config/constants');
const productModel = require('../models/productModel');
const activityModel = require('../models/activityModel');
const accountModel = require('../models/accountModel');
const contactModel = require('../models/contactModel');
const callModel = require('../models/callModel');
const dealModel = require('../models/dealModel');
const auditModel = require('../models/auditModel');
const { isAdmin, assertCanEdit } = require('../middlewares/auth');
const { pick, requireFields, requireOneOf, toId, toRupees, isDateString, todayIST } = require('../utils/helpers');
const { QUAL_FIELDS, cleanQualification, qualificationScore } = require('../utils/qualification');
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
  const accountId = req.query.account_id ? toId(req.query.account_id) : null;
  let userId = req.query.user_id === 'me' ? req.user.id : req.query.user_id ? toId(req.query.user_id) : null;
  // Salespeople see the whole history of an account, but in the call log only their own calls.
  if (!isAdmin(req.user) && !accountId) userId = req.user.id;

  requireOneOf(req.query.outcome || undefined, ACTIVITY_OUTCOMES, 'outcome');
  const rows = await activityModel.list({
    accountId,
    dealId: req.query.deal_id ? toId(req.query.deal_id) : null,
    userId,
    type: req.query.type,
    outcome: req.query.outcome || null,
    review: req.query.review || null,
    from: isDateString(req.query.from) ? req.query.from : null,
    to: isDateString(req.query.to) ? req.query.to : null,
    limit: Math.min(500, parseInt(req.query.limit, 10) || 100),
  });
  res.json(rows);
}

/** One activity with everything: notes, recording, transcript, AI summary, review. */
async function getOne(req, res) {
  const activity = await activityModel.findById(toId(req.params.id), undefined, { withTranscript: true });
  if (!activity) throw new AppError(404, 'Activity not found');
  res.json(activity);
}

/** Admin: mark a call as good / needs coaching, with a comment the salesperson sees. */
async function review(req, res) {
  const id = toId(req.params.id);
  const before = await activityModel.findById(id);
  if (!before) throw new AppError(404, 'Activity not found');
  const status = req.body.status || null;
  requireOneOf(status || undefined, ['good', 'needs_coaching'], 'status');
  const comment = req.body.comment ? String(req.body.comment).trim().slice(0, 2000) : null;

  await activityModel.setReview(id, { status, comment, reviewerId: req.user.id });
  await auditModel.log({
    actorId: req.user.id,
    entity: 'activity',
    entityId: id,
    action: 'review',
    before: { review_status: before.review_status, review_comment: before.review_comment },
    after: { review_status: status, review_comment: comment },
  });
  res.json(await activityModel.findById(id));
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

  // Result of a call made from the browser: must be the user's own call to this account.
  let phoneCall = null;
  if (req.body.call_id && type === 'call') {
    phoneCall = await callModel.findById(toId(req.body.call_id, 'call_id'));
    if (!phoneCall || phoneCall.account_id !== accountId || phoneCall.user_id !== req.user.id) {
      throw new AppError(400, 'This call does not belong to you or to this account');
    }
    if (phoneCall.activity_id) throw new AppError(409, 'The result of this call is already saved');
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
  const nextStep = req.body.next_step ? String(req.body.next_step).trim().slice(0, 255) || null : null;

  // ---- Optional results of the call (sent by the guided "Call result" screen) ----

  // Interested prospect -> open a deal for the product they want.
  let newDeal = null;
  if (req.body.new_deal && !deal) {
    const nd = req.body.new_deal;
    let product = null;
    if (nd.product_id) {
      product = await productModel.findById(toId(nd.product_id, 'new_deal.product_id'));
      if (!product) throw new AppError(400, 'Product not found');
    }
    const min = toRupees(nd.expected_min_inr, 'expected_min_inr') ?? null;
    const max = toRupees(nd.expected_max_inr, 'expected_max_inr') ?? null;
    if (min != null && max != null && min > max) throw new AppError(400, 'Budget "from" cannot be more than "to"');
    newDeal = {
      title: String(nd.title || '').trim() || (product ? `${product.oem_name} ${product.name}` : 'New opportunity'),
      product_id: product ? product.id : null,
      expected_min_inr: min,
      expected_max_inr: max,
    };
  }

  // Move the linked open deal forward, or mark it lost.
  const dealStage = req.body.deal_stage || null;
  const loseReason = req.body.lose_deal_reason ? String(req.body.lose_deal_reason).trim() : null;
  if (dealStage && !OPEN_DEAL_STAGES.includes(dealStage)) throw new AppError(400, 'deal_stage must be an open stage');
  if ((dealStage || loseReason) && !openDeal) throw new AppError(400, 'Pick an open deal to update');
  if (openDeal && (dealStage || loseReason)) assertCanEdit(req.user, openDeal, 'deal');

  // Not interested -> moved to the "Not interested" list (kept, with reason, reviewable).
  const disqualify = req.body.disqualify === true;
  const disqualifyReason = req.body.disqualify_reason ? String(req.body.disqualify_reason).trim().slice(0, 255) : null;

  // Qualification answers captured during the call.
  const qualification = req.body.qualification ? cleanQualification(req.body.qualification) : null;

  const effects = { became_lead: false, deal_created_id: null, deal_stage: null, deal_lost: false, disqualified: false };

  const id = await withTransaction(async (conn) => {
    let stage = account.lifecycle_stage;
    const moveAccount = async (toStage, reason = null) => {
      if (stage === toStage) return;
      await accountModel.changeStage({ account: { ...account, lifecycle_stage: stage }, toStage, changedBy: req.user.id, reason }, conn);
      stage = toStage;
    };

    // 1. New deal (makes the account a lead)
    let dealId = deal ? deal.id : null;
    if (newDeal) {
      dealId = await dealModel.create(
        {
          ...newDeal,
          account_id: accountId,
          owner_id: account.owner_id || req.user.id,
          stage: 'first_call',
          deal_type: 'new',
          first_call_at: type === 'call' ? todayIST() : null,
          created_by: req.user.id,
        },
        conn
      );
      await dealModel.addStageHistory({ dealId, fromStage: null, toStage: 'first_call', changedBy: req.user.id }, conn);
      effects.deal_created_id = dealId;
      if (stage === 'prospect') {
        await moveAccount('lead');
        effects.became_lead = true;
      }
    }

    // 2. The activity itself
    const record = {
      account_id: accountId,
      deal_id: dealId,
      contact_id: contactId,
      user_id: req.user.id,
      type,
      direction: req.body.direction || (type === 'call' ? 'outbound' : null),
      outcome: req.body.outcome || null,
      notes,
      occurred_at: occurredAt,
      duration_seconds: minutesToSeconds(req.body.duration_minutes),
      next_follow_up_at: nextFollowUp,
      next_step: nextFollowUp ? nextStep : null,
      source: phoneCall ? 'telephony' : 'manual',
    };
    const newId = await activityModel.create(record, conn);
    if (phoneCall) {
      if (!(await callModel.linkActivity(phoneCall.id, newId, conn))) throw new AppError(409, 'The result of this call is already saved');
      await callModel.copyDurationToActivity(phoneCall.id, conn);
    }
    if (contactId && req.body.do_not_call === true) await contactModel.update(contactId, { do_not_call: 1 }, conn);
    const saved = await activityModel.findById(newId, conn);

    // Notes are internal; everything else counts as contacting the account.
    if (type !== 'note') await accountModel.recordContact(accountId, saved.occurred_at, conn);
    if (type === 'call') await accountModel.update(accountId, { last_call_outcome: record.outcome }, conn);

    // Qualification answers -> account (merged with what we already knew).
    if (qualification && Object.keys(qualification).length) {
      const merged = { ...pick(account, QUAL_FIELDS), ...qualification };
      await accountModel.updateQualification(accountId, qualification, qualificationScore(merged), conn);
    }

    // 3. Deal stage changes
    if (openDeal && loseReason) {
      await dealModel.setStage(openDeal.id, { stage: 'lost', lostReason: loseReason }, conn);
      await dealModel.addStageHistory({ dealId: openDeal.id, fromStage: openDeal.stage, toStage: 'lost', changedBy: req.user.id }, conn);
      effects.deal_lost = true;
    } else if (openDeal && dealStage && dealStage !== openDeal.stage) {
      await dealModel.setStage(openDeal.id, { stage: dealStage }, conn);
      await dealModel.addStageHistory({ dealId: openDeal.id, fromStage: openDeal.stage, toStage: dealStage, changedBy: req.user.id }, conn);
      effects.deal_stage = dealStage;
    }

    // 4. Put the follow-up (date + what to do) where it belongs:
    //    the new deal, else the open deal (unless it was just lost), else the account.
    const followUp = { next_follow_up_at: nextFollowUp, next_step: nextFollowUp ? nextStep : null };
    const followUpDealId = newDeal ? dealId : openDeal && !loseReason ? openDeal.id : null;
    if (followUpDealId) {
      const dealFields = { ...followUp };
      if (openDeal && type === 'call' && !openDeal.first_call_at) dealFields.first_call_at = saved.occurred_at.slice(0, 10);
      await dealModel.update(followUpDealId, dealFields, conn);
    } else {
      await accountModel.update(accountId, followUp, conn);
    }

    // 5. Positive outcome on a prospect -> it's a lead now.
    if (stage === 'prospect' && PROMOTE_TO_LEAD_OUTCOMES.includes(record.outcome)) {
      await moveAccount('lead');
      effects.became_lead = true;
    }

    // 6. Not interested -> disqualified.
    if (disqualify && ['prospect', 'lead'].includes(stage)) {
      await moveAccount('disqualified', disqualifyReason);
      effects.disqualified = true;
    }

    await auditModel.log(
      { actorId: req.user.id, entity: 'activity', entityId: newId, action: 'create', after: { ...record, effects } },
      conn
    );
    return newId;
  });

  res.status(201).json({ ...(await activityModel.findById(id)), effects });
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

module.exports = { list, getOne, review, create, update, remove };
