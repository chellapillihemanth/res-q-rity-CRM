// Calls placed from the browser. Flow:
//   1. POST /calls        -> we check the contact and create a row with a one-time call_ref
//   2. the browser dials  -> Plivo asks our /plivo/answer what to do (see plivoController)
//   3. POST /activities { call_id } -> the salesperson's result is linked to the call
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const env = require('../config/env');
const accountModel = require('../models/accountModel');
const contactModel = require('../models/contactModel');
const dealModel = require('../models/dealModel');
const callModel = require('../models/callModel');
const plivoService = require('../services/plivoService');
const { isAdmin, assertCanEdit } = require('../middlewares/auth');
const { requireFields, toId } = require('../utils/helpers');
const { toIndianNumber } = require('../utils/phone');
const AppError = require('../utils/AppError');

function assertEnabled() {
  if (!env.plivo.enabled) throw new AppError(503, 'Browser calling is not set up yet');
}

/** Tells the screens whether to call from the browser or hand the number to the phone. */
function config(req, res) {
  const { enabled, record, clientRegion } = env.plivo;
  res.json({ enabled, record: enabled && record, client_region: clientRegion || null });
}

async function token(req, res) {
  assertEnabled();
  res.json({ token: await plivoService.createBrowserToken(req.user.id) });
}

async function create(req, res) {
  assertEnabled();
  requireFields(req.body, ['account_id', 'contact_id']);
  const account = await accountModel.findById(toId(req.body.account_id, 'account_id'));
  if (!account) throw new AppError(404, 'Account not found');
  if (account.owner_id) assertCanEdit(req.user, account, 'account');

  const contact = await contactModel.findById(toId(req.body.contact_id, 'contact_id'));
  if (!contact || contact.account_id !== account.id) throw new AppError(400, 'Contact must belong to this account');
  if (contact.do_not_call) throw new AppError(403, `${contact.name} asked not to be called`);

  let dealId = null;
  if (req.body.deal_id) {
    const deal = await dealModel.findById(toId(req.body.deal_id, 'deal_id'));
    if (!deal || deal.account_id !== account.id) throw new AppError(400, 'Deal must belong to this account');
    dealId = deal.id;
  }

  const number = toIndianNumber(contact.phone);
  if (!number) throw new AppError(400, `"${contact.phone || 'No number'}" is not a complete Indian phone number. Fix it under Contacts.`);

  const ref = crypto.randomBytes(16).toString('hex');
  const id = await callModel.create({
    account_id: account.id,
    contact_id: contact.id,
    deal_id: dealId,
    user_id: req.user.id,
    provider: 'plivo',
    call_ref: ref,
    from_number: env.plivo.callerId,
    to_number: number,
  });
  res.status(201).json({ id, ref, number });
}

async function loadCall(req) {
  const call = await callModel.findById(toId(req.params.id));
  if (!call) throw new AppError(404, 'Call not found');
  return call;
}

async function getStatus(req, res) {
  const call = await loadCall(req);
  if (call.user_id !== req.user.id && !isAdmin(req.user)) throw new AppError(403, 'This is not your call');
  res.json({ id: call.id, status: call.status, answered: Boolean(call.answered_at), duration_seconds: call.duration_seconds });
}

/** My calls that still need a result. */
async function withoutResult(req, res) {
  res.json(await callModel.withoutResult(req.user.id));
}

/** Plays a recording. It goes through us, so only logged-in users can hear it. */
async function recording(req, res) {
  const call = await loadCall(req);
  res.set('Cache-Control', 'private, no-store');

  if (call.recording_path && env.recordingsDir) {
    const file = path.join(env.recordingsDir, path.basename(call.recording_path));
    if (fs.existsSync(file)) return res.type('audio/mpeg').sendFile(path.resolve(file), { cacheControl: false });
  }
  if (!call.recording_url) throw new AppError(404, 'This call has no recording');
  const source = await plivoService.openRecording(call.recording_url, req.get('Range'));
  res.status(source.status).type('audio/mpeg');
  for (const h of ['content-length', 'content-range', 'accept-ranges']) {
    if (source.headers.get(h)) res.set(h, source.headers.get(h));
  }
  // The listener may close the page halfway; that is not an error.
  await pipeline(Readable.fromWeb(source.body), res).catch(() => {});
}

module.exports = { config, token, create, getStatus, withoutResult, recording };
