// Vehicle Routes

const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/vehicleController');

router.post('/schedule', ctrl.scheduleHandler);  // full pipeline: fetch + knapsack
router.post('/knapsack', ctrl.knapsackHandler);  // direct solver with custom input

module.exports = router;
