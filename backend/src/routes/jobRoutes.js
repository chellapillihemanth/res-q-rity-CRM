const express = require('express');
const jobs = require('../controllers/jobController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.post('/renewals/run', requireAdmin, jobs.runRenewals);
router.post('/daily-report/run', requireAdmin, jobs.runDailyReport); // body: { date? }
router.get('/notifications', requireAdmin, jobs.notifications);

module.exports = router;
