// The browser's phone line (Plivo). One line for the whole app, so a call survives page changes.
// Screens use it through CallContext; nothing else should import this file.
import { api, errorMessage } from '../api/client.js';

const RELOGIN_AFTER = 10 * 60 * 60 * 1000; // the login token lasts 12 hours
const IDLE = {
  phase: 'idle', // idle -> connecting -> ringing -> live -> ended
  callId: null,
  answered: false,
  rang: false,
  startedAt: null, // when they answered
  endedAt: null,
  muted: false,
  weak: false, // poor internet
  error: '',
};

let state = IDLE;
let client = null;
let loggedInAt = 0;
let loginWaiter = null;
let attempt = 0; // goes up with every call and hang-up, so late answers from an old call are ignored
const listeners = new Set();

function set(patch) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn(state));
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const getState = () => state;
export const isBusy = () => ['connecting', 'ringing', 'live'].includes(state.phase);

function finish(error = '') {
  if (!isBusy()) return;
  set({ phase: 'ended', endedAt: Date.now(), muted: false, weak: false, error });
}

/** Loads the Plivo code only when it is needed (it is large). */
async function getClient(region) {
  if (client) return client;
  const mod = await import('plivo-browser-sdk');
  const Plivo = mod.default?.default || mod.default;
  const options = { debug: 'ERROR', permOnClick: true, closeProtection: true };
  if (region) options.clientRegion = region;
  const c = new Plivo(options).client;

  c.on('onLogin', () => loginWaiter?.resolve());
  c.on('onLoginFailed', (cause) => loginWaiter?.reject(new Error(`Could not connect the phone line (${cause || 'unknown reason'}).`)));
  c.on('onLogout', () => {
    loggedInAt = 0;
  });
  c.on('onCallConnected', () => state.phase === 'connecting' && set({ phase: 'ringing', rang: true }));
  c.on('onCallAnswered', () => isBusy() && set({ phase: 'live', rang: true, answered: true, startedAt: Date.now() }));
  c.on('onCallTerminated', () => finish());
  c.on('onCallFailed', () => finish(state.rang || state.answered ? '' : 'The call could not be connected.'));
  c.on('onPermissionDenied', () => finish('Plivo did not allow this call. Ask the admin to check the calling setup.'));
  c.on('mediaMetrics', (m) => m?.group === 'network' && set({ weak: Boolean(m.active) }));
  client = c;
  return c;
}

async function login(region) {
  const c = await getClient(region);
  if (c.isLoggedIn && Date.now() - loggedInAt < RELOGIN_AFTER) return c;
  const { data } = await api.post('/calls/token');
  let timer;
  try {
    await new Promise((resolve, reject) => {
      loginWaiter = { resolve, reject };
      timer = setTimeout(() => reject(new Error('The phone line did not answer. Check your internet and try again.')), 15000);
      c.loginWithAccessToken(data.token);
    });
  } finally {
    clearTimeout(timer);
    loginWaiter = null;
  }
  loggedInAt = Date.now();
  return c;
}

/** Asks for the microphone first, so a problem is explained before anyone's phone rings. */
async function checkMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot make calls. Use Chrome or Edge.');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
  } catch (err) {
    if (err.name === 'NotFoundError') throw new Error('No microphone found. Connect a headset and try again.');
    if (err.name === 'NotReadableError') throw new Error('Another app is using the microphone. Close it and try again.');
    throw new Error('The microphone is blocked. Click the icon left of the web address, allow the microphone, and try again.');
  }
}

/** target = { accountId, contactId, dealId } */
export async function dial(target, region) {
  if (isBusy()) return;
  const mine = ++attempt;
  const stopped = () => mine !== attempt;
  set({ ...IDLE, phase: 'connecting' });
  try {
    await checkMicrophone();
    if (stopped()) return;
    const c = await login(region);
    if (stopped()) return;
    const { data } = await api.post('/calls', { account_id: target.accountId, contact_id: target.contactId, deal_id: target.dealId || null });
    if (stopped()) return;
    set({ callId: data.id });
    // The server looks up the real number again; the one-time code says which call this is.
    if (c.call(data.number, { 'X-PH-CallRef': data.ref }) === false) throw new Error('The call could not be started. Try again.');
  } catch (err) {
    if (!stopped()) finish(errorMessage(err));
  }
}

export function hangUp() {
  if (!isBusy()) return;
  attempt++;
  client?.hangup();
  finish();
}

export function toggleMute() {
  if (state.phase !== 'live') return;
  if (state.muted) client.unmute();
  else client.mute();
  set({ muted: !state.muted });
}

/** For "press 1 for sales" menus. */
export function sendDigit(digit) {
  if (state.phase === 'live') client.sendDtmf(digit);
}

/** Ready for the next call. */
export function reset() {
  if (!isBusy()) set(IDLE);
}

/** On CRM log out. */
export function disconnect() {
  hangUp();
  if (client && loggedInAt) client.logout();
  loggedInAt = 0;
  set(IDLE);
}
