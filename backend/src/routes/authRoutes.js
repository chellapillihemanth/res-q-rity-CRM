const express = require('express');
const rateLimit = require('express-rate-limit');
const auth = require('../controllers/authController');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

// Slows down password guessing. Behind Vercel the whole team can share one IP, so the strict
// limit is per IP + email; the looser per-IP limit stops one machine trying many accounts.
const FIFTEEN_MINUTES = 15 * 60 * 1000;
const limiterOptions = { windowMs: FIFTEEN_MINUTES, standardHeaders: true, legacyHeaders: false };
const ipLimiter = rateLimit({ ...limiterOptions, limit: 100 });
const accountLimiter = rateLimit({
  ...limiterOptions,
  limit: 10,
  keyGenerator: (req) => `${req.ip}|${String(req.body?.email ?? '').trim().toLowerCase()}`,
});

router.post('/login', ipLimiter, accountLimiter, auth.login);
router.post('/logout', requireAuth, auth.logout);
router.get('/me', requireAuth, auth.me);
router.post('/change-password', requireAuth, auth.changePassword);

module.exports = router;
