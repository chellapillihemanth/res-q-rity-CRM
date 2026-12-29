// Client POCs. Editing a contact requires edit rights on its account.
const { withTransaction } = require('../config/db');
const accountModel = require('../models/accountModel');
const contactModel = require('../models/contactModel');
const auditModel = require('../models/auditModel');
const { assertCanEdit } = require('../middlewares/auth');
const { pick, requireFields, toId } = require('../utils/helpers');
const AppError = require('../utils/AppError');

function cleanContactInput(body) {
  const data = pick(body, contactModel.EDITABLE_FIELDS);
  if (data.name !== undefined) {
    data.name = String(data.name || '').trim();
    if (!data.name) throw new AppError(400, 'Contact name cannot be empty');
  }
  if (data.email) data.email = String(data.email).trim().toLowerCase();
  if (data.is_primary !== undefined) data.is_primary = data.is_primary ? 1 : 0;
  if (data.do_not_call !== undefined) data.do_not_call = data.do_not_call ? 1 : 0;
  return data;
}

async function loadAccountForEdit(user, accountId) {
  const account = await accountModel.findById(accountId);
  if (!account) throw new AppError(404, 'Account not found');
  assertCanEdit(user, account, 'account');
  return account;
}

async function listByAccount(req, res) {
  res.json(await contactModel.listByAccount(toId(req.params.accountId)));
}

async function create(req, res) {
  const accountId = toId(req.params.accountId);
  await loadAccountForEdit(req.user, accountId);
  requireFields(req.body, ['name']);
  const data = cleanContactInput(req.body);

  const id = await withTransaction(async (conn) => {
    if (data.is_primary) await contactModel.clearPrimary(accountId, conn);
    const newId = await contactModel.create({ ...data, account_id: accountId }, conn);
    await auditModel.log({ actorId: req.user.id, entity: 'contact', entityId: newId, action: 'create', after: { ...data, account_id: accountId } }, conn);
    return newId;
  });
  res.status(201).json(await contactModel.findById(id));
}

async function update(req, res) {
  const id = toId(req.params.id);
  const before = await contactModel.findById(id);
  if (!before) throw new AppError(404, 'Contact not found');
  await loadAccountForEdit(req.user, before.account_id);

  const data = cleanContactInput(req.body);
  await withTransaction(async (conn) => {
    if (data.is_primary) await contactModel.clearPrimary(before.account_id, conn);
    await contactModel.update(id, data, conn);
    await auditModel.log({ actorId: req.user.id, entity: 'contact', entityId: id, action: 'update', before, after: data }, conn);
  });
  res.json(await contactModel.findById(id));
}

async function remove(req, res) {
  const id = toId(req.params.id);
  const contact = await contactModel.findById(id);
  if (!contact) throw new AppError(404, 'Contact not found');
  await loadAccountForEdit(req.user, contact.account_id);

  await contactModel.softDelete(id);
  await auditModel.log({ actorId: req.user.id, entity: 'contact', entityId: id, action: 'delete', before: contact });
  res.json({ ok: true });
}

module.exports = { listByAccount, create, update, remove };
