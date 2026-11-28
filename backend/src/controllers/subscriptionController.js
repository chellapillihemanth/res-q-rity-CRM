// Subscriptions = tools sold to a client ("projects"). Drive renewals.
const { withTransaction } = require('../config/db');
const { SUBSCRIPTION_STATUSES } = require('../config/constants');
const accountModel = require('../models/accountModel');
const contactModel = require('../models/contactModel');
const dealModel = require('../models/dealModel');
const oemModel = require('../models/oemModel');
const productModel = require('../models/productModel');
const subscriptionModel = require('../models/subscriptionModel');
const auditModel = require('../models/auditModel');
const { assertCanEdit } = require('../middlewares/auth');
const { pick, requireFields, requireOneOf, toId, toRupees, isDateString } = require('../utils/helpers');
const AppError = require('../utils/AppError');

/** Validates fields and that linked contacts/deal belong to the right account / OEM. */
async function cleanSubscriptionInput(body, accountId, productIdFallback) {
  const data = pick(body, subscriptionModel.EDITABLE_FIELDS);
  requireOneOf(data.status, SUBSCRIPTION_STATUSES, 'status');

  for (const field of ['start_date', 'first_renewal_date', 'next_renewal_date']) {
    if (data[field] != null && !isDateString(data[field])) throw new AppError(400, `${field} must be YYYY-MM-DD`);
  }
  if (data.term_months !== undefined) {
    const n = parseInt(data.term_months, 10);
    if (!Number.isInteger(n) || n < 1 || n > 120) throw new AppError(400, 'term_months must be between 1 and 120');
    data.term_months = n;
  }
  if (data.value_inr !== undefined) data.value_inr = toRupees(data.value_inr, 'value_inr');
  if (data.licenses != null) data.licenses = parseInt(data.licenses, 10) || null;

  const productId = data.product_id ? toId(data.product_id, 'product_id') : productIdFallback;
  const product = productId ? await productModel.findById(productId) : null;
  if (data.product_id !== undefined) {
    if (!product) throw new AppError(400, 'Product not found');
    data.product_id = product.id;
  }

  if (data.client_contact_id) {
    const contact = await contactModel.findById(toId(data.client_contact_id, 'client_contact_id'));
    if (!contact || contact.account_id !== accountId) throw new AppError(400, 'Client contact must belong to this account');
    data.client_contact_id = contact.id;
  }
  if (data.oem_contact_id) {
    const oemContact = await oemModel.findContactById(toId(data.oem_contact_id, 'oem_contact_id'));
    if (!oemContact) throw new AppError(400, 'OEM contact not found');
    if (product && oemContact.oem_id !== product.oem_id) throw new AppError(400, "OEM contact must belong to the product's OEM");
    data.oem_contact_id = oemContact.id;
  }
  return data;
}

async function list(req, res) {
  requireOneOf(req.query.status, SUBSCRIPTION_STATUSES, 'status');
  const rows = await subscriptionModel.list({
    accountId: req.query.account_id ? toId(req.query.account_id) : null,
    status: req.query.status,
    dueWithinDays: req.query.due_within ? parseInt(req.query.due_within, 10) : null,
    ownerId: req.query.owner_id === 'me' ? req.user.id : req.query.owner_id ? toId(req.query.owner_id) : null,
  });
  res.json(rows);
}

async function getOne(req, res) {
  const sub = await subscriptionModel.findById(toId(req.params.id));
  if (!sub) throw new AppError(404, 'Subscription not found');
  res.json(sub);
}

async function create(req, res) {
  requireFields(req.body, ['account_id', 'product_id', 'start_date']);
  const accountId = toId(req.body.account_id, 'account_id');
  const account = await accountModel.findById(accountId);
  if (!account) throw new AppError(404, 'Account not found');
  assertCanEdit(req.user, account, 'account');

  const data = await cleanSubscriptionInput(req.body, accountId);
  if (!data.term_months) data.term_months = 12;

  if (req.body.deal_id) {
    const deal = await dealModel.findById(toId(req.body.deal_id, 'deal_id'));
    if (!deal || deal.account_id !== accountId) throw new AppError(400, 'Deal must belong to this account');
    data.deal_id = deal.id;
  }

  const id = await withTransaction(async (conn) => {
    const newId = await subscriptionModel.create({ ...data, account_id: accountId }, conn);
    // Anyone with an active subscription is a customer.
    await accountModel.changeStage({ account, toStage: 'customer', changedBy: req.user.id }, conn);
    await auditModel.log({ actorId: req.user.id, entity: 'subscription', entityId: newId, action: 'create', after: { ...data, account_id: accountId } }, conn);
    return newId;
  });

  res.status(201).json(await subscriptionModel.findById(id));
}

async function update(req, res) {
  const id = toId(req.params.id);
  const before = await subscriptionModel.findById(id);
  if (!before) throw new AppError(404, 'Subscription not found');
  assertCanEdit(req.user, before, 'subscription'); // owner_id here is the account owner

  const data = await cleanSubscriptionInput(req.body, before.account_id, before.product_id);
  await withTransaction(async (conn) => {
    await subscriptionModel.update(id, data, conn);
    await auditModel.log({ actorId: req.user.id, entity: 'subscription', entityId: id, action: 'update', before, after: data }, conn);
  });
  res.json(await subscriptionModel.findById(id));
}

async function remove(req, res) {
  const id = toId(req.params.id);
  const sub = await subscriptionModel.findById(id);
  if (!sub) throw new AppError(404, 'Subscription not found');
  await subscriptionModel.softDelete(id);
  await auditModel.log({ actorId: req.user.id, entity: 'subscription', entityId: id, action: 'delete', before: sub });
  res.json({ ok: true });
}

module.exports = { list, getOne, create, update, remove };
