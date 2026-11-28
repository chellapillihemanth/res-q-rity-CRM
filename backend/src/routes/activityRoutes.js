const express = require('express');
const activities = require('../controllers/activityController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.get('/', activities.list); // ?account_id=&deal_id=&user_id=me&type=call&outcome=&review=unreviewed&from=&to=
router.post('/', activities.create);
router.get('/:id', activities.getOne);
router.patch('/:id', activities.update);
router.patch('/:id/review', requireAdmin, activities.review); // { status: good|needs_coaching|null, comment }
router.delete('/:id', requireAdmin, activities.remove);

module.exports = router;
