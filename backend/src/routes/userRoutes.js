const express = require('express');
const users = require('../controllers/userController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

// Any logged-in user can see the user list (needed for owner dropdowns).
router.get('/', users.list);

router.post('/', requireAdmin, users.create);
router.post('/transfer', requireAdmin, users.transferOwnership);
router.patch('/:id', requireAdmin, users.update);
router.post('/:id/reset-password', requireAdmin, users.resetPassword);

module.exports = router;
