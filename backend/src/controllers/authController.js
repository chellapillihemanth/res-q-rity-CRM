// Login / logout / current user / change password.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const userModel = require('../models/userModel');
const sessionModel = require('../models/sessionModel');
const { COOKIE_NAME } = require('../middlewares/auth');
const { requireFields } = require('../utils/helpers');
const AppError = require('../utils/AppError');

const cookieOptions = {
  httpOnly: true, // JavaScript in the browser can't read it (protects against XSS token theft)
  sameSite: 'lax',
  secure: env.isProd,
  maxAge: env.sessionHours * 60 * 60 * 1000,
};

async function login(req, res) {
  requireFields(req.body, ['email', 'password']);
  const email = String(req.body.email).trim().toLowerCase();

  const user = await userModel.findByEmailWithPassword(email);
  const passwordOk = user && (await bcrypt.compare(String(req.body.password), user.password_hash));
  if (!passwordOk) throw new AppError(401, 'Invalid email or password');
  if (!user.is_active) throw new AppError(403, 'Your account has been deactivated');

  const sessionId = await sessionModel.create({
    userId: user.id,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });

  const token = jwt.sign({ uid: user.id, sid: sessionId }, env.jwtSecret, {
    expiresIn: `${env.sessionHours}h`,
  });

  res.cookie(COOKIE_NAME, token, cookieOptions);
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}

async function logout(req, res) {
  await sessionModel.close(req.sessionId);
  res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: undefined });
  res.json({ ok: true });
}

async function me(req, res) {
  res.json({ user: req.user });
}

async function changePassword(req, res) {
  requireFields(req.body, ['current_password', 'new_password']);
  if (String(req.body.new_password).length < 8) {
    throw new AppError(400, 'New password must be at least 8 characters');
  }

  const user = await userModel.findByEmailWithPassword(req.user.email);
  const ok = await bcrypt.compare(String(req.body.current_password), user.password_hash);
  if (!ok) throw new AppError(400, 'Current password is incorrect');

  const hash = await bcrypt.hash(String(req.body.new_password), 12);
  await userModel.update(req.user.id, { password_hash: hash });
  res.json({ ok: true });
}

module.exports = { login, logout, me, changePassword };
