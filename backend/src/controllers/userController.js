// Admin-only user management, including handing over a salesperson's book of business.
const bcrypt = require('bcryptjs');
const { withTransaction } = require('../config/db');
const { ROLES } = require('../config/constants');
const userModel = require('../models/userModel');
const sessionModel = require('../models/sessionModel');
const accountModel = require('../models/accountModel');
const dealModel = require('../models/dealModel');
const auditModel = require('../models/auditModel');
const { requireFields, requireOneOf, toId } = require('../utils/helpers');
const AppError = require('../utils/AppError');

async function list(req, res) {
  res.json(await userModel.list());
}

async function create(req, res) {
  requireFields(req.body, ['name', 'email', 'password']);
  const role = req.body.role || ROLES.SALES;
  requireOneOf(role, Object.values(ROLES), 'role');
  if (String(req.body.password).length < 8) throw new AppError(400, 'Password must be at least 8 characters');

  const email = String(req.body.email).trim().toLowerCase();
  const passwordHash = await bcrypt.hash(String(req.body.password), 12);
  const id = await userModel.create({ name: String(req.body.name).trim(), email, passwordHash, role });

  await auditModel.log({ actorId: req.user.id, entity: 'user', entityId: id, action: 'create', after: { email, role } });
  res.status(201).json(await userModel.findById(id));
}

async function update(req, res) {
  const id = toId(req.params.id);
  const before = await userModel.findById(id);
  if (!before) throw new AppError(404, 'User not found');

  const fields = {};
  if (req.body.name !== undefined) fields.name = String(req.body.name).trim();
  if (req.body.role !== undefined) {
    requireOneOf(req.body.role, Object.values(ROLES), 'role');
    fields.role = req.body.role;
  }
  if (req.body.is_active !== undefined) fields.is_active = req.body.is_active ? 1 : 0;

  if (id === req.user.id && (fields.is_active === 0 || fields.role === ROLES.SALES)) {
    throw new AppError(400, 'You cannot deactivate or demote your own account');
  }

  await withTransaction(async (conn) => {
    await userModel.update(id, fields, conn);
    if (fields.is_active === 0) await sessionModel.closeAllForUser(id, conn); // force logout
    await auditModel.log({ actorId: req.user.id, entity: 'user', entityId: id, action: 'update', before, after: fields }, conn);
  });

  res.json(await userModel.findById(id));
}

async function resetPassword(req, res) {
  const id = toId(req.params.id);
  requireFields(req.body, ['password']);
  if (String(req.body.password).length < 8) throw new AppError(400, 'Password must be at least 8 characters');
  if (!(await userModel.findById(id))) throw new AppError(404, 'User not found');

  const hash = await bcrypt.hash(String(req.body.password), 12);
  await withTransaction(async (conn) => {
    await userModel.update(id, { password_hash: hash }, conn);
    await sessionModel.closeAllForUser(id, conn);
    await auditModel.log({ actorId: req.user.id, entity: 'user', entityId: id, action: 'reset_password' }, conn);
  });
  res.json({ ok: true });
}

/**
 * Hand over everything one user owns to another:
 * all their accounts + all their OPEN deals. Won/lost deals keep the original owner
 * so revenue history stays credited to whoever closed it.
 */
async function transferOwnership(req, res) {
  requireFields(req.body, ['from_user_id', 'to_user_id']);
  const fromId = toId(req.body.from_user_id, 'from_user_id');
  const toUserId = toId(req.body.to_user_id, 'to_user_id');
  if (fromId === toUserId) throw new AppError(400, 'Choose two different users');

  const target = await userModel.findById(toUserId);
  if (!target || !target.is_active) throw new AppError(400, 'Target user must exist and be active');

  const reason = req.body.reason || 'Bulk handover';

  const result = await withTransaction(async (conn) => {
    const accountIds = await accountModel.listIdsByOwner(fromId, conn);
    for (const accountId of accountIds) {
      await accountModel.update(accountId, { owner_id: toUserId }, conn);
      await accountModel.addOwnershipHistory(
        { entityType: 'account', entityId: accountId, fromUserId: fromId, toUserId, reason, changedBy: req.user.id },
        conn
      );
    }

    const [openDeals] = await conn.query(
      "SELECT id FROM deals WHERE owner_id = ? AND deleted_at IS NULL AND stage NOT IN ('won','lost')",
      [fromId]
    );
    for (const deal of openDeals) {
      await dealModel.update(deal.id, { owner_id: toUserId }, conn);
      await accountModel.addOwnershipHistory(
        { entityType: 'deal', entityId: deal.id, fromUserId: fromId, toUserId, reason, changedBy: req.user.id },
        conn
      );
    }

    const summary = { accounts: accountIds.length, open_deals: openDeals.length };
    await auditModel.log(
      { actorId: req.user.id, entity: 'user', entityId: fromId, action: 'transfer_ownership', after: { to_user_id: toUserId, ...summary } },
      conn
    );
    return summary;
  });

  res.json({ ok: true, transferred: result });
}

module.exports = { list, create, update, resetPassword, transferOwnership };
