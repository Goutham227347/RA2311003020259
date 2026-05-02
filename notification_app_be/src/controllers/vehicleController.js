/*
 * Vehicle Controller
 * 
 * REST endpoints for the vehicle maintenance scheduler.
 * The heavy lifting happens in vehicleService — this is just the HTTP layer.
 */

const vehicleService = require('../services/vehicleService');
const { Log } = require('../../../logging_middleware/logger');

// POST /api/vehicle/schedule
// kicks off the full pipeline: fetch data → run knapsack → return results
async function scheduleHandler(req, res, next) {
  Log('backend', 'info', 'controller', 'scheduleHandler: received scheduling request');

  try {
    const scheduleResult = await vehicleService.runScheduler();

    Log('backend', 'info', 'controller', 
      `scheduleHandler: done — maxImpact=${scheduleResult.data.maxImpact}, picked ${scheduleResult.data.selectedTasks.length} tasks`
    );

    res.status(200).json({
      success: true,
      message: 'Vehicle maintenance schedule optimized successfully',
      data: scheduleResult.data,
    });
  } catch (err) {
    Log('backend', 'error', 'controller', `scheduleHandler: failed — ${err.message}`);
    next(err);
  }
}

// POST /api/vehicle/knapsack
// direct knapsack solver — you pass in tasks + capacity in the body
// handy for testing with custom inputs
async function knapsackHandler(req, res, next) {
  Log('backend', 'info', 'controller', 'knapsackHandler: direct solver request received');

  try {
    const { tasks, capacity } = req.body;

    // basic input validation
    if (!Array.isArray(tasks) || tasks.length === 0) {
      Log('backend', 'warn', 'controller', 'knapsackHandler: invalid tasks array');
      return res.status(400).json({
        success: false,
        error: 'Validation Error',
        message: 'tasks must be a non-empty array',
      });
    }
    if (typeof capacity !== 'number' || capacity <= 0) {
      Log('backend', 'warn', 'controller', 'knapsackHandler: invalid capacity value');
      return res.status(400).json({
        success: false,
        error: 'Validation Error',
        message: 'capacity must be a positive number',
      });
    }

    const knapsackResult = vehicleService.solveKnapsack(tasks, capacity);
    Log('backend', 'info', 'controller', `knapsackHandler: solved — maxImpact=${knapsackResult.maxImpact}`);

    res.status(200).json({
      success: true,
      message: 'Knapsack problem solved',
      data: knapsackResult,
    });
  } catch (err) {
    Log('backend', 'error', 'controller', `knapsackHandler: failed — ${err.message}`);
    next(err);
  }
}

module.exports = { scheduleHandler, knapsackHandler };
