const express = require('express');
const multer = require('multer');
const imports = require('../controllers/importController');

const router = express.Router();

// Keep the uploaded CSV in memory (max 5 MB); we parse it and throw it away.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /\.csv$/i.test(file.originalname)),
});

router.post('/apollo', upload.single('file'), imports.importApollo); // form-data: file, dry_run, owner_id

module.exports = router;
