const express = require('express');
const jobs = require('../controllers/jobController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.post('/renewals/run', requireAdmin, jobs.runRenewals);
router.get('/notifications', requireAdmin, jobs.notifications);

module.exports = router;
