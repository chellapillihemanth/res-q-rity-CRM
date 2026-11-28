const express = require('express');
const oems = require('../controllers/oemController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.get('/', oems.listContacts); // ?oem_id=
router.patch('/:id', oems.updateContact);
router.delete('/:id', requireAdmin, oems.removeContact);

module.exports = router;
