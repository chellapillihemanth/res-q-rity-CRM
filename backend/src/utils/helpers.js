// Small reusable helpers for controllers and models.
const AppError = require('./AppError');

/** Keep only allowed keys from `obj`; empty strings become null. */
function pick(obj = {}, allowedKeys = []) {
  const out = {};
  for (const key of allowedKeys) {
    if (obj[key] !== undefined) out[key] = obj[key] === '' ? null : obj[key];
  }
  return out;
}

/** Turns { a: 1, b: 2 } into { clause: '`a` = ?, `b` = ?', values: [1, 2] } for UPDATE queries. */
function buildSet(fields) {
  const keys = Object.keys(fields);
  return {
    clause: keys.map((k) => `\`${k}\` = ?`).join(', '),
    values: keys.map((k) => fields[k]),
  };
}

/** Throws 400 if any of the listed fields is missing/empty. */
function requireFields(body, fields) {
  const missing = fields.filter((f) => body[f] === undefined || body[f] === null || body[f] === '');
  if (missing.length) throw new AppError(400, `Missing required field(s): ${missing.join(', ')}`);
}

/** Throws 400 if value is set but not in the allowed list. */
function requireOneOf(value, allowed, fieldName) {
  if (value !== undefined && value !== null && !allowed.includes(value)) {
    throw new AppError(400, `${fieldName} must be one of: ${allowed.join(', ')}`);
  }
}

/** Reads ?page=&limit= safely. */
function getPagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 50));
  return { page, limit, offset: (page - 1) * limit };
}

/** Parses a positive integer id from a route param. */
function toId(value, name = 'id') {
  const id = parseInt(value, 10);
  if (!Number.isInteger(id) || id <= 0) throw new AppError(400, `Invalid ${name}`);
  return id;
}

/** Converts money input to whole rupees (or null). Rejects negatives / non-numbers. */
function toRupees(value, fieldName) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new AppError(400, `${fieldName} must be a positive number`);
  return Math.round(n);
}

/** Extracts "acme.com" from "https://www.acme.com/about" or "john@acme.com". */
function extractDomain(input) {
  if (!input) return null;
  let s = String(input).trim().toLowerCase();
  if (s.includes('@')) s = s.split('@').pop();
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '');
  s = s.split('/')[0].split('?')[0];
  return s || null;
}

/** Current Indian financial year (April to March) as { from, to } in YYYY-MM-DD. */
function currentFinancialYear(today = new Date()) {
  const year = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  return { from: `${year}-04-01`, to: `${year + 1}-03-31` };
}

/** Today's date in India as 'YYYY-MM-DD'. */
function todayIST() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function isDateString(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

module.exports = {
  pick,
  buildSet,
  requireFields,
  requireOneOf,
  getPagination,
  toId,
  toRupees,
  extractDomain,
  currentFinancialYear,
  todayIST,
  isDateString,
};
