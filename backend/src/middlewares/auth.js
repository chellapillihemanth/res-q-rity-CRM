// Authentication + authorization middlewares.
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { ROLES } = require('../config/constants');
const sessionModel = require('../models/sessionModel');
const AppError = require('../utils/AppError');

const COOKIE_NAME = 'crm_session';

/** Requires a valid login cookie. Sets req.user = { id, name, email, role } and req.sessionId. */
async function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) throw new AppError(401, 'Please log in');

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AppError(401, 'Session expired, please log in again');
  }

  // The session must still be open (not logged out) and the user must still be active.
  const row = await sessionModel.findActiveWithUser(payload.sid, payload.uid);
  if (!row) throw new AppError(401, 'Session ended, please log in again');
  if (!row.is_active) throw new AppError(401, 'Your account has been deactivated');

  req.user = { id: row.user_id, name: row.name, email: row.email, role: row.role };
  req.sessionId = row.session_id;

  // Heartbeat for time-on-platform tracking (fire and forget).
  sessionModel.touch(row.session_id).catch(() => {});

  next();
}

/** Allows only the given roles, e.g. requireRole('admin'). Use after requireAuth. */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) throw new AppError(403, 'You do not have permission to do this');
    next();
  };
}

const requireAdmin = requireRole(ROLES.ADMIN);

function isAdmin(user) {
  return user.role === ROLES.ADMIN;
}

/** Owner of the record or an admin may edit it. */
function assertCanEdit(user, record, what = 'record') {
  if (isAdmin(user) || record.owner_id === user.id) return;
  throw new AppError(403, `Only the owner or an admin can change this ${what}`);
}

module.exports = { COOKIE_NAME, requireAuth, requireRole, requireAdmin, isAdmin, assertCanEdit };
