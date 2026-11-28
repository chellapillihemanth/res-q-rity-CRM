// Change history for any record, e.g. GET /api/audit/account/12
const auditModel = require('../models/auditModel');
const { toId } = require('../utils/helpers');
const AppError = require('../utils/AppError');

const ALLOWED_ENTITIES = ['account', 'contact', 'deal', 'activity', 'subscription', 'oem', 'oem_contact', 'product', 'user'];

async function historyFor(req, res) {
  const { entity } = req.params;
  if (!ALLOWED_ENTITIES.includes(entity)) throw new AppError(400, 'Unknown entity');
  res.json(await auditModel.listForEntity(entity, toId(req.params.id)));
}

module.exports = { historyFor };
