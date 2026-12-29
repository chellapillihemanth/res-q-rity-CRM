// Everything that talks to Plivo (the phone company): login tokens, signature checks, recordings.
// Docs: https://plivo.com/docs/voice
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const env = require('../config/env');
const settingModel = require('../models/settingModel');
const callModel = require('../models/callModel');
const AppError = require('../utils/AppError');

const { plivo } = env;
const TOKEN_SECONDS = 12 * 60 * 60;
const basicAuth = () => `Basic ${Buffer.from(`${plivo.authId}:${plivo.authToken}`).toString('base64')}`;

async function plivoPost(resource, body) {
  let res;
  try {
    res = await fetch(`${plivo.apiUrl}/Account/${plivo.authId}/${resource}`, {
      method: 'POST',
      headers: { Authorization: basicAuth(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    console.error('[plivo] not reachable:', err.message);
    throw new AppError(502, 'The calling service is not reachable. Try again in a minute.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`[plivo] ${resource} failed:`, res.status, JSON.stringify(data));
    if (res.status === 401) throw new AppError(502, 'Plivo did not accept our keys. Ask the admin to check PLIVO_AUTH_ID and PLIVO_AUTH_TOKEN.');
    throw new AppError(502, 'The calling service refused the request. Ask the admin to check the Plivo account.');
  }
  return data;
}

/**
 * An "application" in Plivo holds the web addresses it calls when a call starts and ends.
 * We create ours once and remember its id; it is updated if the CRM's address changes.
 */
async function getAppId() {
  const saved = await settingModel.get('plivo_app');
  if (saved?.authId === plivo.authId && saved.webhookUrl === plivo.webhookUrl) return saved.appId;

  const urls = {
    answer_url: `${plivo.webhookUrl}/api/plivo/answer`,
    answer_method: 'POST',
    hangup_url: `${plivo.webhookUrl}/api/plivo/hangup`,
    hangup_method: 'POST',
  };
  let appId = saved?.authId === plivo.authId ? saved.appId : null;
  if (appId) await plivoPost(`Application/${appId}/`, urls);
  else appId = (await plivoPost('Application/', { app_name: `resqrity-crm-${Date.now()}`, ...urls })).app_id;

  await settingModel.set('plivo_app', { authId: plivo.authId, webhookUrl: plivo.webhookUrl, appId });
  return appId;
}

/** Short-lived pass that lets one salesperson's browser place calls (never receive). */
async function createBrowserToken(userId) {
  const now = Math.floor(Date.now() / 1000);
  const data = await plivoPost('JWT/Token/', {
    iss: plivo.authId,
    sub: `crmuser${userId}`,
    nbf: now - 30,
    exp: now + TOKEN_SECONDS,
    per: { voice: { incoming_allow: false, outgoing_allow: true } },
    app: String(await getAppId()),
  });
  return data.token;
}

/** Plivo's V3 signature for a POST to `url` (our webhook addresses never have a ?query). */
function signatureFor(url, params, nonce) {
  const keys = Object.keys(params).sort();
  const text = keys.map((k) => [].concat(params[k]).map(String).sort().map((v) => k + v).join('')).join('');
  return crypto
    .createHmac('sha256', plivo.authToken)
    .update(`${url}${keys.length ? '?' : ''}${text}.${nonce}`)
    .digest('base64');
}

/** True only if the request was really sent by Plivo. */
function isFromPlivo(req) {
  const nonce = req.get('X-Plivo-Signature-V3-Nonce');
  const sent = req.get('X-Plivo-Signature-V3');
  if (!nonce || !sent) return false;
  const expected = Buffer.from(signatureFor(plivo.webhookUrl + req.originalUrl, req.body || {}, nonce));
  return sent.split(',').some((s) => {
    const given = Buffer.from(s.trim());
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
}

/* ---------------- Recordings ---------------- */

/** Opens a recording at Plivo. Our keys are sent only to plivo.com. */
async function openRecording(url, range) {
  const { protocol, hostname } = new URL(url);
  const isPlivo = hostname === 'plivo.com' || hostname.endsWith('.plivo.com');
  const trusted = isPlivo || hostname.endsWith('.amazonaws.com');
  if (!trusted || !/^https?:$/.test(protocol)) throw new AppError(502, 'Unexpected recording address');

  const headers = {};
  if (isPlivo && protocol === 'https:') headers.Authorization = basicAuth();
  if (range) headers.Range = range;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new AppError(res.status === 404 ? 404 : 502, 'The recording is not available');
  return res;
}

/** Keeps our own copy, because Plivo deletes recordings after a while. Needs RECORDINGS_DIR. */
async function copyRecording(call) {
  if (!env.recordingsDir || !call.recording_url || call.recording_path) return;
  await fs.promises.mkdir(env.recordingsDir, { recursive: true });
  const name = `call-${call.id}.mp3`;
  const temp = path.join(env.recordingsDir, `${name}.part`);
  const res = await openRecording(call.recording_url);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(temp));
  await fs.promises.rename(temp, path.join(env.recordingsDir, name));
  await callModel.update(call.id, { recording_path: name });
}

async function copyMissingRecordings() {
  if (!env.recordingsDir) return;
  for (const call of await callModel.recordingsToCopy()) {
    await copyRecording(call).catch((err) => console.error(`[plivo] recording of call ${call.id} not copied:`, err.message));
  }
}

module.exports = { createBrowserToken, signatureFor, isFromPlivo, openRecording, copyRecording, copyMissingRecordings };
