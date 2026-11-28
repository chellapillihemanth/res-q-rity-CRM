// Deals = the pipeline. Stage changes carry the important business rules.
const { withTransaction } = require('../config/db');
const { DEAL_STAGES, OPEN_DEAL_STAGES, CLOSED_DEAL_STAGES, DEAL_TYPES } = require('../config/constants');
const accountModel = require('../models/accountModel');
const dealModel = require('../models/dealModel');
const productModel = require('../models/productModel');
const subscriptionModel = require('../models/subscriptionModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { isAdmin, assertCanEdit } = require('../middlewares/auth');
const { pick, requireFields, requireOneOf, toId, toRupees, getPagination } = require('../utils/helpers');
const AppError = require('../utils/AppError');

async function cleanDealInput(body) {
  const data = pick(body, dealModel.EDITABLE_FIELDS);
  requireOneOf(data.deal_type, DEAL_TYPES, 'deal_type');

  if (data.title !== undefined) {
    data.title = String(data.title || '').trim();
    if (!data.title) throw new AppError(400, 'Deal title cannot be empty');
  }
  if (data.expected_min_inr !== undefined) data.expected_min_inr = toRupees(data.expected_min_inr, 'expected_min_inr');
  if (data.expected_max_inr !== undefined) data.expected_max_inr = toRupees(data.expected_max_inr, 'expected_max_inr');
  if (data.expected_min_inr != null && data.expected_max_inr != null && data.expected_min_inr > data.expected_max_inr) {
    throw new AppError(400, 'Expected minimum cannot be more than expected maximum');
  }
  if (data.product_id) {
    data.product_id = toId(data.product_id, 'product_id');
    if (!(await productModel.findById(data.product_id))) throw new AppError(400, 'Product not found');
  }
  return data;
}

async function list(req, res) {
  const { limit, offset } = getPagination({ ...req.query, limit: req.query.limit || 200 });
  requireOneOf(req.query.stage, DEAL_STAGES, 'stage');
  const ownerId = req.query.owner_id === 'me' ? req.user.id : req.query.owner_id ? toId(req.query.owner_id) : null;

  const rows = await dealModel.list({
    stage: req.query.stage,
    status: req.query.status,
    ownerId,
    accountId: req.query.account_id ? toId(req.query.account_id) : null,
    search: req.query.search,
    followUp: req.query.follow_up,
    limit,
    offset,
  });
  res.json(rows);
}

async function getOne(req, res) {
  const id = toId(req.params.id);
  const deal = await dealModel.findById(id);
  if (!deal) throw new AppError(404, 'Deal not found');
  const stageHistory = await dealModel.getStageHistory(id);
  res.json({ ...deal, stageHistory });
}

async function create(req, res) {
  requireFields(req.body, ['account_id', 'title']);
  const accountId = toId(req.body.account_id, 'account_id');
  const account = await accountModel.findById(accountId);
  if (!account) throw new AppError(404, 'Account not found');
  if (account.owner_id) assertCanEdit(req.user, account, 'account');

  const data = await cleanDealInput(req.body);
  const stage = req.body.stage || 'first_call';
  if (!OPEN_DEAL_STAGES.includes(stage)) throw new AppError(400, 'A new deal must start in an open stage');

  let ownerId = req.user.id;
  if (isAdmin(req.user)) {
    ownerId = req.body.owner_id ? toId(req.body.owner_id, 'owner_id') : account.owner_id || req.user.id;
    if (!(await userModel.findById(ownerId))) throw new AppError(400, 'Owner not found');
  }

  const id = await withTransaction(async (conn) => {
    const record = { ...data, account_id: accountId, stage, owner_id: ownerId, created_by: req.user.id };
    const newId = await dealModel.create(record, conn);
    await dealModel.addStageHistory({ dealId: newId, fromStage: null, toStage: stage, changedBy: req.user.id }, conn);

    // Opening a deal with a prospect means they engaged -> they are now a lead.
    if (account.lifecycle_stage === 'prospect') {
      await accountModel.changeStage({ account, toStage: 'lead', changedBy: req.user.id }, conn);
    }

    await auditModel.log({ actorId: req.user.id, entity: 'deal', entityId: newId, action: 'create', after: record }, conn);
    return newId;
  });

  res.status(201).json(await dealModel.findById(id));
}

async function update(req, res) {
  const id = toId(req.params.id);
  const before = await dealModel.findById(id);
  if (!before) throw new AppError(404, 'Deal not found');
  assertCanEdit(req.user, before, 'deal');

  const data = await cleanDealInput(req.body);
  // Re-check min/max against the stored value when only one side is sent.
  const min = data.expected_min_inr !== undefined ? data.expected_min_inr : before.expected_min_inr;
  const max = data.expected_max_inr !== undefined ? data.expected_max_inr : before.expected_max_inr;
  if (min != null && max != null && min > max) throw new AppError(400, 'Expected minimum cannot be more than expected maximum');

  await withTransaction(async (conn) => {
    await dealModel.update(id, data, conn);
    await auditModel.log({ actorId: req.user.id, entity: 'deal', entityId: id, action: 'update', before, after: data }, conn);
  });
  res.json(await dealModel.findById(id));
}

/**
 * Rules:
 *  - won  needs final_value_inr; the account becomes a customer;
 *         a won renewal deal pushes its subscription's renewal date forward one term.
 *  - lost needs lost_reason.
 *  - only an admin can reopen a won/lost deal (protects revenue numbers).
 */
async function changeStage(req, res) {
  const id = toId(req.params.id);
  requireFields(req.body, ['stage']);
  const stage = req.body.stage;
  requireOneOf(stage, DEAL_STAGES, 'stage');

  const deal = await dealModel.findById(id);
  if (!deal) throw new AppError(404, 'Deal not found');
  assertCanEdit(req.user, deal, 'deal');
  if (deal.stage === stage) return res.json(deal);

  if (CLOSED_DEAL_STAGES.includes(deal.stage) && !isAdmin(req.user)) {
    throw new AppError(403, 'Only an admin can reopen a closed deal');
  }

  let finalValueInr = null;
  if (stage === 'won') {
    finalValueInr = toRupees(req.body.final_value_inr, 'final_value_inr');
    if (!finalValueInr) throw new AppError(400, 'Final deal value is required to mark a deal as won');
  }
  const lostReason = req.body.lost_reason ? String(req.body.lost_reason).trim() : '';
  if (stage === 'lost' && !lostReason) throw new AppError(400, 'A reason is required to mark a deal as lost');

  await withTransaction(async (conn) => {
    await dealModel.setStage(id, { stage, finalValueInr, lostReason }, conn);
    await dealModel.addStageHistory({ dealId: id, fromStage: deal.stage, toStage: stage, changedBy: req.user.id }, conn);

    if (stage === 'won') {
      const account = await accountModel.findById(deal.account_id, conn);
      if (account) await accountModel.changeStage({ account, toStage: 'customer', changedBy: req.user.id }, conn);

      if (deal.deal_type === 'renewal' && deal.parent_subscription_id) {
        await subscriptionModel.extendAfterRenewal(deal.parent_subscription_id, finalValueInr, conn);
      }
    }

    await auditModel.log(
      {
        actorId: req.user.id,
        entity: 'deal',
        entityId: id,
        action: 'stage_change',
        before: { stage: deal.stage },
        after: { stage, final_value_inr: finalValueInr, lost_reason: lostReason || null },
      },
      conn
    );
  });

  const updated = await dealModel.findById(id);
  // Tell the UI to offer "create subscription" after a new/upsell win.
  res.json({ ...updated, suggest_subscription: stage === 'won' && deal.deal_type !== 'renewal' });
}

async function reassign(req, res) {
  const id = toId(req.params.id);
  requireFields(req.body, ['owner_id']);
  const newOwnerId = toId(req.body.owner_id, 'owner_id');

  const deal = await dealModel.findById(id);
  if (!deal) throw new AppError(404, 'Deal not found');
  const newOwner = await userModel.findById(newOwnerId);
  if (!newOwner || !newOwner.is_active) throw new AppError(400, 'New owner must be an active user');

  await withTransaction(async (conn) => {
    await dealModel.update(id, { owner_id: newOwnerId }, conn);
    await accountModel.addOwnershipHistory(
      { entityType: 'deal', entityId: id, fromUserId: deal.owner_id, toUserId: newOwnerId, reason: req.body.reason, changedBy: req.user.id },
      conn
    );
    await auditModel.log(
      { actorId: req.user.id, entity: 'deal', entityId: id, action: 'reassign', before: { owner_id: deal.owner_id }, after: { owner_id: newOwnerId } },
      conn
    );
  });
  res.json(await dealModel.findById(id));
}

async function remove(req, res) {
  const id = toId(req.params.id);
  const deal = await dealModel.findById(id);
  if (!deal) throw new AppError(404, 'Deal not found');
  await dealModel.softDelete(id);
  await auditModel.log({ actorId: req.user.id, entity: 'deal', entityId: id, action: 'delete', before: deal });
  res.json({ ok: true });
}

module.exports = { list, getOne, create, update, changeStage, reassign, remove };
