// All API routes. Everything except /auth/login requires a logged-in user.
const express = require('express');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

router.use('/auth', require('./authRoutes'));
router.use('/plivo', require('./plivoRoutes')); // Plivo's servers (checked by signature)

router.use(requireAuth); // ---- everything below needs login ----

router.use('/users', require('./userRoutes'));
router.use('/accounts', require('./accountRoutes'));
router.use('/contacts', require('./contactRoutes'));
router.use('/deals', require('./dealRoutes'));
router.use('/activities', require('./activityRoutes'));
router.use('/calls', require('./callRoutes'));
router.use('/my-day', require('./myDayRoutes'));
router.use('/subscriptions', require('./subscriptionRoutes'));
router.use('/oems', require('./oemRoutes'));
router.use('/products', require('./productRoutes'));
router.use('/oem-contacts', require('./oemContactRoutes'));
router.use('/reports', require('./reportRoutes'));
router.use('/import', require('./importRoutes'));
router.use('/audit', require('./auditRoutes'));
router.use('/jobs', require('./jobRoutes'));

module.exports = router;
