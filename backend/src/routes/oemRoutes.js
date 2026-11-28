const express = require('express');
const oems = require('../controllers/oemController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.get('/', oems.list);
router.post('/', oems.create);
router.get('/:id', oems.getOne);
router.patch('/:id', oems.update);
router.delete('/:id', requireAdmin, oems.remove);

router.post('/:oemId/contacts', oems.createContact);

module.exports = router;
