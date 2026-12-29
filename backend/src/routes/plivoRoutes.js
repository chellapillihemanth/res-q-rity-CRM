// Called by Plivo's servers, not by our screens. No login: the signature proves who is calling.
const express = require('express');
const plivo = require('../controllers/plivoController');

const router = express.Router();

router.use(express.urlencoded({ extended: false, limit: '1mb' }));
router.use(plivo.requirePlivo);

router.post('/answer', plivo.answer);
router.post('/hangup', plivo.hangup);
router.post('/calls/:ref/event', plivo.event);
router.post('/calls/:ref/result', plivo.result);
router.post('/calls/:ref/recording', plivo.recording);
router.post('/calls/:ref/transcript', plivo.transcript);

module.exports = router;
