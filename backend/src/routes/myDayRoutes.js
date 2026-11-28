const express = require('express');
const myDay = require('../controllers/myDayController');

const router = express.Router();

router.get('/', myDay.getMyDay); // admin: ?owner_id=<id>|all

module.exports = router;
