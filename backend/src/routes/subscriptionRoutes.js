const express = require('express');
const subs = require('../controllers/subscriptionController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.get('/', subs.list); // ?status=active&due_within=60&account_id=&owner_id=me
router.post('/', subs.create);
router.get('/:id', subs.getOne);
router.patch('/:id', subs.update);
router.delete('/:id', requireAdmin, subs.remove);

module.exports = router;
