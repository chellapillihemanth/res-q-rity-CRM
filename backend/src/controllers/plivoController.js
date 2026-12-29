// Requests that Plivo sends to us while a call happens. Every request is checked with Plivo's signature.
const env = require('../config/env');
const callModel = require('../models/callModel');
const plivoService = require('../services/plivoService');
const AppError = require('../utils/AppError');

const RING_SECONDS = 45;
const MAX_CALL_SECONDS = 2 * 60 * 60;

// Plivo's words -> our calls.status (used when nobody answered)
const STATUS = { busy: 'busy', timeout: 'no_answer', 'no-answer': 'no_answer', cancel: 'cancelled', failed: 'failed' };

function requirePlivo(req, res, next) {
  if (!env.plivo.enabled || !plivoService.isFromPlivo(req)) {
    console.warn(`[plivo] refused ${req.originalUrl}: signature does not match (is CLIENT_URL the public address?)`);
    throw new AppError(403, 'Invalid signature');
  }
  next();
}

function sendXml(res, content = '') {
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><Response>${content}</Response>`);
}

/** The browser started a call: tell Plivo which number to ring, and with which caller ID. */
async function answer(req, res) {
  const header = Object.keys(req.body).find((k) => k.toLowerCase() === 'x-ph-callref');
  const call = header && req.body.CallUUID ? await callModel.claim(String(req.body[header]), String(req.body.CallUUID)) : null;
  if (!call) {
    console.warn('[plivo] call without a valid one-time code was rejected');
    return sendXml(res, '<Hangup/>');
  }

  // The number comes from our database, never from the browser.
  const base = `${env.plivo.webhookUrl}/api/plivo/calls/${call.call_ref}`;
  const transcribe = env.plivo.transcribe ? ` transcriptionType="auto" transcriptionUrl="${base}/transcript"` : '';
  const record = env.plivo.record
    ? `<Record startOnDialAnswer="true" redirect="false" fileFormat="mp3" maxLength="${MAX_CALL_SECONDS}" callbackUrl="${base}/recording"${transcribe}/>`
    : '';
  sendXml(
    res,
    `${record}<Dial callerId="${call.from_number}" timeout="${RING_SECONDS}" timeLimit="${MAX_CALL_SECONDS}" ` +
      `action="${base}/result" callbackUrl="${base}/event"><Number>${call.to_number}</Number></Dial>`
  );
}

async function findCall(req) {
  const call = await callModel.findByRef(req.params.ref);
  if (!call) throw new AppError(404, 'Call not found');
  return call;
}

/** Live events of the lead's side: answered, hung up. */
async function event(req, res) {
  const call = await findCall(req);
  const { DialAction, DialBLegDuration } = req.body;
  if (DialAction === 'answer' || DialAction === 'connected') await callModel.markAnswered(call.id);
  if (DialAction === 'hangup' && Number(DialBLegDuration) > 0) await callModel.setDuration(call.id, Math.round(Number(DialBLegDuration)));
  res.json({ ok: true });
}

/** The lead's side is over (talked, busy, no answer...). An empty reply also ends the browser's side. */
async function result(req, res) {
  const call = await findCall(req);
  const { DialStatus, DialHangupCause } = req.body;
  if (DialStatus === 'completed') await callModel.markAnswered(call.id);
  await callModel.finish(call.id, { status: STATUS[DialStatus] || 'failed', cause: DialHangupCause ? String(DialHangupCause).slice(0, 100) : null });
  sendXml(res);
}

/** The browser's side ended. Matters when the salesperson hangs up while it is still ringing. */
async function hangup(req, res) {
  const header = Object.keys(req.body).find((k) => k.toLowerCase() === 'x-ph-callref');
  const call = header ? await callModel.findByRef(String(req.body[header])) : null;
  if (call && !call.ended_at) await callModel.finish(call.id, { status: 'cancelled' });
  res.json({ ok: true });
}

async function recording(req, res) {
  const call = await findCall(req);
  const url = req.body.RecordUrl || req.body.record_url;
  if (url) {
    await callModel.update(call.id, { recording_url: String(url).slice(0, 500) });
    plivoService
      .copyRecording(await callModel.findById(call.id))
      .catch((err) => console.error(`[plivo] recording of call ${call.id} not copied yet:`, err.message));
  }
  res.json({ ok: true });
}

async function transcript(req, res) {
  const call = await findCall(req);
  const text = req.body.transcription;
  if (text) await callModel.update(call.id, { transcript: typeof text === 'string' ? text : JSON.stringify(text, null, 2) });
  else console.warn(`[plivo] no transcript for call ${call.id}:`, req.body.error || 'empty');
  res.json({ ok: true });
}

module.exports = { requirePlivo, answer, event, result, hangup, recording, transcript };
