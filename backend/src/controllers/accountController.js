// Accounts = companies. Prospects and Leads pages are both this controller with a stage filter.
const { withTransaction } = require('../config/db');
const { LIFECYCLE_STAGES, ACCOUNT_SOURCES } = require('../config/constants');
const accountModel = require('../models/accountModel');
const contactModel = require('../models/contactModel');
const dealModel = require('../models/dealModel');
const subscriptionModel = require('../models/subscriptionModel');
const activityModel = require('../models/activityModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { isAdmin, assertCanEdit } = require('../middlewares/auth');
const {
  pick,
  requireFields,
  requireOneOf,
  getPagination,
  toId,
  extractDomain,
} = require('../utils/helpers');
const AppError = require('../utils/AppError');
const { QUAL_FIELDS, cleanQualification, qualificationScore } = require('../utils/qualification');

const PROSPECT_VIEWS = ['new', 'trying', 'not_now', 'not_interested', 'converted'];

/** Clean and validate the editable fields from a request body. */
function cleanAccountInput(body) {
  const data = pick(body, accountModel.EDITABLE_FIELDS);
  requireOneOf(data.source, ACCOUNT_SOURCES, 'source');
  if (data.name !== undefined) {
    data.name = String(data.name || '').trim();
    if (!data.name) throw new AppError(400, 'Account name cannot be empty');
  }
  if (data.domain !== undefined || data.website !== undefined) {
    data.domain = extractDomain(data.domain) || extractDomain(data.website) || null;
  }
  if (data.employee_count !== undefined && data.employee_count !== null) {
    const n = parseInt(data.employee_count, 10);
    data.employee_count = Number.isInteger(n) && n >= 0 ? n : null;
  }
  return data;
}

async function list(req, res) {
  const { page, limit, offset } = getPagination(req.query);
  requireOneOf(req.query.stage, LIFECYCLE_STAGES, 'stage');

  requireOneOf(req.query.view, PROSPECT_VIEWS, 'view');

  const ownerId = req.query.owner_id === 'me' ? req.user.id : req.query.owner_id ? toId(req.query.owner_id) : null;
  const { rows, total } = await accountModel.list({
    stage: req.query.stage,
    view: req.query.view,
    ownerId,
    search: req.query.search,
    source: req.query.source,
    limit,
    offset,
  });
  res.json({ data: rows, page, limit, total });
}

async function stageCounts(req, res) {
  res.json(await accountModel.countByStage());
}

/** Counts for the Prospects page tabs (new / trying / not now / not interested / became lead). */
async function prospectCounts(req, res) {
  const ownerId = req.query.owner_id === 'me' ? req.user.id : req.query.owner_id ? toId(req.query.owner_id) : null;
  res.json(await accountModel.prospectCounts({ ownerId }));
}

/** Save what we learned about the prospect (need, tools, users, decision maker, budget, timeline). */
async function updateQualification(req, res) {
  const id = toId(req.params.id);
  const account = await accountModel.findById(id);
  if (!account) throw new AppError(404, 'Account not found');
  assertCanEdit(req.user, account, 'account');

  const fields = cleanQualification(req.body);
  const score = qualificationScore({ ...pick(account, QUAL_FIELDS), ...fields });
  await withTransaction(async (conn) => {
    await accountModel.updateQualification(id, fields, score, conn);
    await auditModel.log({ actorId: req.user.id, entity: 'account', entityId: id, action: 'update', before: account, after: fields }, conn);
  });
  res.json(await accountModel.findById(id));
}

/** Full account page: account + contacts + deals + subscriptions + history. */
async function getOne(req, res) {
  const id = toId(req.params.id);
  const account = await accountModel.findById(id);
  if (!account) throw new AppError(404, 'Account not found');

  const [contacts, deals, subscriptions, stageHistory, ownershipHistory, activities] = await Promise.all([
    contactModel.listByAccount(id),
    dealModel.list({ accountId: id }),
    subscriptionModel.list({ accountId: id }),
    accountModel.getStageHistory(id),
    accountModel.getOwnershipHistory(id),
    activityModel.list({ accountId: id, limit: 200 }),
  ]);

  res.json({ account, contacts, deals, subscriptions, stageHistory, ownershipHistory, activities });
}

async function create(req, res) {
  requireFields(req.body, ['name']);
  const data = cleanAccountInput(req.body);

  const stage = req.body.lifecycle_stage || 'prospect';
  requireOneOf(stage, ['prospect', 'lead'], 'lifecycle_stage');

  // Avoid duplicate companies: same domain = same company (unless explicitly overridden).
  if (data.domain && !req.body.allow_duplicate) {
    const existing = await accountModel.findByDomain(data.domain);
    if (existing && !existing.deleted_at) {
      throw new AppError(409, `"${existing.name}" already uses the domain ${data.domain}`, {
        existing_id: existing.id,
      });
    }
  }

  // Sales always own what they create; admin can assign to someone else.
  let ownerId = req.user.id;
  if (isAdmin(req.user) && req.body.owner_id) {
    ownerId = toId(req.body.owner_id, 'owner_id');
    if (!(await userModel.findById(ownerId))) throw new AppError(400, 'Owner not found');
  }

  // Optional main contact person sent together with the company: { contact: { name, title, email, phone } }
  const contact = pick(req.body.contact || {}, ['name', 'title', 'email', 'phone']);
  if (contact.email) contact.email = String(contact.email).trim().toLowerCase();
  if (!contact.name) contact.name = contact.email || null;
  const hasContact = Boolean(contact.name || contact.phone);
  if (hasContact && !contact.name) throw new AppError(400, 'Contact person needs a name or an email');

  const id = await withTransaction(async (conn) => {
    const record = { ...data, lifecycle_stage: stage, owner_id: ownerId, created_by: req.user.id };
    const newId = await accountModel.create(record, conn);
    await accountModel.addStageHistory({ accountId: newId, fromStage: null, toStage: stage, changedBy: req.user.id }, conn);
    if (hasContact) {
      await contactModel.create({ ...contact, account_id: newId, is_primary: 1 }, conn);
    }
    await auditModel.log({ actorId: req.user.id, entity: 'account', entityId: newId, action: 'create', after: record }, conn);
    return newId;
  });

  res.status(201).json(await accountModel.findById(id));
}

async function update(req, res) {
  const id = toId(req.params.id);
  const before = await accountModel.findById(id);
  if (!before) throw new AppError(404, 'Account not found');
  assertCanEdit(req.user, before, 'account');

  const data = cleanAccountInput(req.body);
  await withTransaction(async (conn) => {
    await accountModel.update(id, data, conn);
    await auditModel.log({ actorId: req.user.id, entity: 'account', entityId: id, action: 'update', before, after: data }, conn);
  });

  res.json(await accountModel.findById(id));
}

/** Prospect -> Lead (conversion), Lead -> Disqualified, etc. */
async function changeStage(req, res) {
  const id = toId(req.params.id);
  requireFields(req.body, ['stage']);
  requireOneOf(req.body.stage, LIFECYCLE_STAGES, 'stage');

  const account = await accountModel.findById(id);
  if (!account) throw new AppError(404, 'Account not found');
  assertCanEdit(req.user, account, 'account');

  await withTransaction(async (conn) => {
    const changed = await accountModel.changeStage(
      { account, toStage: req.body.stage, changedBy: req.user.id, reason: req.body.reason },
      conn
    );
    if (changed) {
      await auditModel.log(
        {
          actorId: req.user.id,
          entity: 'account',
          entityId: id,
          action: 'stage_change',
          before: { lifecycle_stage: account.lifecycle_stage },
          after: { lifecycle_stage: req.body.stage, reason: req.body.reason || null },
        },
        conn
      );
    }
  });

  res.json(await accountModel.findById(id));
}

/** Admin: give this account (and optionally its open deals) to another user. */
async function reassign(req, res) {
  const id = toId(req.params.id);
  requireFields(req.body, ['owner_id']);
  const newOwnerId = toId(req.body.owner_id, 'owner_id');
  const includeDeals = req.body.include_open_deals !== false;

  const account = await accountModel.findById(id);
  if (!account) throw new AppError(404, 'Account not found');
  const newOwner = await userModel.findById(newOwnerId);
  if (!newOwner || !newOwner.is_active) throw new AppError(400, 'New owner must be an active user');

  await withTransaction(async (conn) => {
    const reason = req.body.reason || null;
    await accountModel.update(id, { owner_id: newOwnerId }, conn);
    await accountModel.addOwnershipHistory(
      { entityType: 'account', entityId: id, fromUserId: account.owner_id, toUserId: newOwnerId, reason, changedBy: req.user.id },
      conn
    );

    if (includeDeals) {
      const deals = await dealModel.listOpenByAccount(id, conn);
      for (const deal of deals) {
        if (deal.owner_id === newOwnerId) continue;
        await dealModel.update(deal.id, { owner_id: newOwnerId }, conn);
        await accountModel.addOwnershipHistory(
          { entityType: 'deal', entityId: deal.id, fromUserId: deal.owner_id, toUserId: newOwnerId, reason, changedBy: req.user.id },
          conn
        );
      }
    }

    await auditModel.log(
      { actorId: req.user.id, entity: 'account', entityId: id, action: 'reassign', before: { owner_id: account.owner_id }, after: { owner_id: newOwnerId } },
      conn
    );
  });

  res.json(await accountModel.findById(id));
}

async function remove(req, res) {
  const id = toId(req.params.id);
  const account = await accountModel.findById(id);
  if (!account) throw new AppError(404, 'Account not found');

  await withTransaction(async (conn) => {
    await accountModel.softDelete(id, conn);
    await auditModel.log({ actorId: req.user.id, entity: 'account', entityId: id, action: 'delete', before: account }, conn);
  });
  res.json({ ok: true });
}

module.exports = {
  list,
  stageCounts,
  prospectCounts,
  getOne,
  create,
  update,
  updateQualification,
  changeStage,
  reassign,
  remove,
};
