const express = require('express');
const oems = require('../controllers/oemController');
const { requireAdmin } = require('../middlewares/auth');

const router = express.Router();

router.get('/', oems.listProducts); // ?oem_id=
router.post('/', oems.createProduct);
router.patch('/:id', oems.updateProduct);
router.delete('/:id', requireAdmin, oems.removeProduct);

module.exports = router;
