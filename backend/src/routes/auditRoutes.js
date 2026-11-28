const express = require('express');
const audit = require('../controllers/auditController');

const router = express.Router();

router.get('/:entity/:id', audit.historyFor);

module.exports = router;
