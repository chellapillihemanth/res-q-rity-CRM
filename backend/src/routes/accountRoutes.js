const express = require('express');
const accounts = require('../controllers/accountController');
const contacts = require('../controllers/contactController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.get('/', accounts.list); // ?stage=prospect|lead|customer&search=&owner_id=me&page=1
router.get('/stage-counts', accounts.stageCounts);
router.get('/prospect-counts', accounts.prospectCounts); // ?owner_id=me
router.post('/', accounts.create);
router.get('/:id', accounts.getOne);
router.patch('/:id', accounts.update);
router.patch('/:id/stage', accounts.changeStage);
router.patch('/:id/qualification', accounts.updateQualification);
router.patch('/:id/owner', requireAdmin, accounts.reassign);
router.delete('/:id', requireAdmin, accounts.remove);

// Contacts nested under an account
router.get('/:accountId/contacts', contacts.listByAccount);
router.post('/:accountId/contacts', contacts.create);

module.exports = router;
