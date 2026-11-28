const express = require('express');
const deals = require('../controllers/dealController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.get('/', deals.list); // ?status=open|won|lost&stage=&owner_id=me&account_id=&follow_up=due
router.post('/', deals.create);
router.get('/:id', deals.getOne);
router.patch('/:id', deals.update);
router.patch('/:id/stage', deals.changeStage);
router.patch('/:id/owner', requireAdmin, deals.reassign);
router.delete('/:id', requireAdmin, deals.remove);

module.exports = router;
