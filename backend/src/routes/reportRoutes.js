const express = require('express');
const reports = require('../controllers/reportController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.get('/dashboard', reports.dashboard); // ?from=YYYY-MM-DD&to=YYYY-MM-DD&owner_id=
router.get('/sessions', requireAdmin, reports.sessions); // ?from=&to=&user_id=
router.get('/daily-activity', requireAdmin, reports.dailyActivity); // ?from=&to=&user_id=
router.get('/activity', requireAdmin, reports.activityFeed); // ?user_id=

module.exports = router;
