const express = require('express');
const calls = require('../controllers/callController');

const router = express.Router();

router.get('/config', calls.config);
router.post('/token', calls.token);
router.get('/without-result', calls.withoutResult);
router.post('/', calls.create); // { account_id, contact_id, deal_id? }
router.get('/:id', calls.getStatus);
router.get('/:id/recording', calls.recording);

module.exports = router;
