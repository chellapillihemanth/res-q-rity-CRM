// OEMs (vendors), their products and their contacts.
const oemModel = require('../models/oemModel');
const productModel = require('../models/productModel');
const auditModel = require('../models/auditModel');
const { pick, requireFields, toId } = require('../utils/helpers');
const AppError = require('../utils/AppError');

// ---- OEMs ----

async function list(req, res) {
  res.json(await oemModel.list());
}

async function getOne(req, res) {
  const id = toId(req.params.id);
  const oem = await oemModel.findById(id);
  if (!oem) throw new AppError(404, 'OEM not found');
  const [products, contacts] = await Promise.all([productModel.list({ oemId: id }), oemModel.listContacts(id)]);
  res.json({ ...oem, products, contacts });
}

async function create(req, res) {
  requireFields(req.body, ['name']);
  const data = pick(req.body, oemModel.EDITABLE_FIELDS);
  data.name = String(data.name).trim();
  const id = await oemModel.create(data);
  await auditModel.log({ actorId: req.user.id, entity: 'oem', entityId: id, action: 'create', after: data });
  res.status(201).json(await oemModel.findById(id));
}

async function update(req, res) {
  const id = toId(req.params.id);
  const before = await oemModel.findById(id);
  if (!before) throw new AppError(404, 'OEM not found');
  const data = pick(req.body, oemModel.EDITABLE_FIELDS);
  await oemModel.update(id, data);
  await auditModel.log({ actorId: req.user.id, entity: 'oem', entityId: id, action: 'update', before, after: data });
  res.json(await oemModel.findById(id));
}

async function remove(req, res) {
  const id = toId(req.params.id);
  if (!(await oemModel.findById(id))) throw new AppError(404, 'OEM not found');
  await oemModel.softDelete(id);
  await auditModel.log({ actorId: req.user.id, entity: 'oem', entityId: id, action: 'delete' });
  res.json({ ok: true });
}

// ---- Products ----

async function listProducts(req, res) {
  res.json(await productModel.list({ oemId: req.query.oem_id ? toId(req.query.oem_id) : null }));
}

async function createProduct(req, res) {
  requireFields(req.body, ['oem_id', 'name']);
  const data = pick(req.body, productModel.EDITABLE_FIELDS);
  data.oem_id = toId(data.oem_id, 'oem_id');
  if (!(await oemModel.findById(data.oem_id))) throw new AppError(400, 'OEM not found');
  data.name = String(data.name).trim();
  const id = await productModel.create(data);
  await auditModel.log({ actorId: req.user.id, entity: 'product', entityId: id, action: 'create', after: data });
  res.status(201).json(await productModel.findById(id));
}

async function updateProduct(req, res) {
  const id = toId(req.params.id);
  const before = await productModel.findById(id);
  if (!before) throw new AppError(404, 'Product not found');
  const data = pick(req.body, ['name', 'category']);
  await productModel.update(id, data);
  await auditModel.log({ actorId: req.user.id, entity: 'product', entityId: id, action: 'update', before, after: data });
  res.json(await productModel.findById(id));
}

async function removeProduct(req, res) {
  const id = toId(req.params.id);
  if (!(await productModel.findById(id))) throw new AppError(404, 'Product not found');
  await productModel.softDelete(id);
  await auditModel.log({ actorId: req.user.id, entity: 'product', entityId: id, action: 'delete' });
  res.json({ ok: true });
}

// ---- OEM contacts ----

async function listContacts(req, res) {
  res.json(await oemModel.listContacts(req.query.oem_id ? toId(req.query.oem_id) : null));
}

async function createContact(req, res) {
  const oemId = toId(req.params.oemId, 'oemId');
  if (!(await oemModel.findById(oemId))) throw new AppError(404, 'OEM not found');
  requireFields(req.body, ['name']);
  const data = pick(req.body, oemModel.CONTACT_FIELDS);
  if (data.email) data.email = String(data.email).trim().toLowerCase();
  const id = await oemModel.createContact({ ...data, oem_id: oemId });
  await auditModel.log({ actorId: req.user.id, entity: 'oem_contact', entityId: id, action: 'create', after: data });
  res.status(201).json(await oemModel.findContactById(id));
}

async function updateContact(req, res) {
  const id = toId(req.params.id);
  const before = await oemModel.findContactById(id);
  if (!before) throw new AppError(404, 'OEM contact not found');
  const data = pick(req.body, oemModel.CONTACT_FIELDS);
  await oemModel.updateContact(id, data);
  await auditModel.log({ actorId: req.user.id, entity: 'oem_contact', entityId: id, action: 'update', before, after: data });
  res.json(await oemModel.findContactById(id));
}

async function removeContact(req, res) {
  const id = toId(req.params.id);
  if (!(await oemModel.findContactById(id))) throw new AppError(404, 'OEM contact not found');
  await oemModel.softDeleteContact(id);
  await auditModel.log({ actorId: req.user.id, entity: 'oem_contact', entityId: id, action: 'delete' });
  res.json({ ok: true });
}

module.exports = {
  list,
  getOne,
  create,
  update,
  remove,
  listProducts,
  createProduct,
  updateProduct,
  removeProduct,
  listContacts,
  createContact,
  updateContact,
  removeContact,
};
