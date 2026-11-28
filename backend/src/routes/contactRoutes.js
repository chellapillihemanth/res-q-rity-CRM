const express = require('express');
const contacts = require('../controllers/contactController');

const router = express.Router();

router.patch('/:id', contacts.update);
router.delete('/:id', contacts.remove);

module.exports = router;
