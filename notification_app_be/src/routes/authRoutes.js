// Auth Routes

const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/authController');

router.post('/register', ctrl.registerHandler);
router.post('/authenticate', ctrl.authenticateHandler);
router.get('/status', ctrl.statusHandler);

module.exports = router;
