const express = require('express');
const activities = require('../controllers/activityController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.get('/', activities.list); // ?account_id=&deal_id=&user_id=me&type=call&from=&to=
router.post('/', activities.create);
router.patch('/:id', activities.update);
router.delete('/:id', requireAdmin, activities.remove);

module.exports = router;
