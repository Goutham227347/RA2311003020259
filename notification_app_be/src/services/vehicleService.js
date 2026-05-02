/*
 * Vehicle Maintenance Scheduler
 * 
 * This is the core DSA problem — a classic 0/1 Knapsack.
 * We're trying to maximize the total maintenance impact score
 * while staying within the available mechanic hours budget.
 * 
 * Using dynamic programming to maximize impact under constraints:
 *   - Time complexity:  O(n * W)  where n = tasks, W = total hours
 *   - Space complexity: O(W)     (1D array instead of 2D matrix)
 * 
 * We also track which items were selected using a keep[][] table
 * so we can backtrack and report the actual chosen tasks.
 */

const { apiClient } = require('../utils/apiClient');
const { Log } = require('../../../logging_middleware/logger');

// fetches depot data from the evaluation service API
async function fetchDepots() {
  Log('backend', 'info', 'controller', 'fetchDepots: pulling depot data from evaluation service');
  try {
    const response = await apiClient.get('/evaluation-service/depots');
    const rawData = response.data;

    // the API might return the array directly or nested under a key
    const depotList = Array.isArray(rawData) ? rawData : (rawData.depots || rawData.data || []);
    Log('backend', 'info', 'controller', `fetchDepots: got ${depotList.length} depots`);
    return depotList;
  } catch (err) {
    Log('backend', 'error', 'controller', `fetchDepots failed: ${err.message}`);
    throw err;
  }
}

// fetches vehicle/task data from the evaluation service API
async function fetchVehicles() {
  Log('backend', 'info', 'controller', 'fetchVehicles: pulling vehicle data from evaluation service');
  try {
    const response = await apiClient.get('/evaluation-service/vehicles');
    const rawData = response.data;

    const vehicleList = Array.isArray(rawData) ? rawData : (rawData.vehicles || rawData.data || []);
    Log('backend', 'info', 'controller', `fetchVehicles: got ${vehicleList.length} vehicles`);
    return vehicleList;
  } catch (err) {
    Log('backend', 'error', 'controller', `fetchVehicles failed: ${err.message}`);
    throw err;
  }
}

/**
 * solveKnapsack - the actual DP solver
 * 
 * @param {Array} maintenanceTasks - each task has { hours, impact, name, ... }
 * @param {number} totalHours - the knapsack capacity (mechanic hours available)
 * @returns {Object} - { maxImpact, hoursUsed, selectedTasks, ... }
 */
function solveKnapsack(maintenanceTasks, totalHours) {
  const startTime = Date.now();
  const n = maintenanceTasks.length;

  Log('backend', 'info', 'domain', `solveKnapsack: starting with ${n} tasks, capacity=${totalHours} hours`);

  // handling edge case when no tasks are available or zero capacity
  if (n === 0 || totalHours <= 0) {
    Log('backend', 'warn', 'domain', 'solveKnapsack: nothing to schedule (empty tasks or zero hours)');
    return {
      maxImpact: 0,
      hoursUsed: 0,
      selectedTasks: [],
      tasksConsidered: n,
      computationTimeMs: Date.now() - startTime,
    };
  }

  // optimizing space complexity — using 1D DP array instead of 2D
  // dp[w] represents the best impact we can get with exactly w hours
  const W = Math.floor(totalHours);
  const dp = new Array(W + 1).fill(0);

  // keep[i][w] tells us whether we included task i at capacity w
  // we need this to backtrack and find which tasks were actually picked
  const keep = Array.from({ length: n }, () => new Array(W + 1).fill(false));

  for (let i = 0; i < n; i++) {
    const taskHours = Math.floor(maintenanceTasks[i].hours || maintenanceTasks[i].time || maintenanceTasks[i].weight || 0);
    const taskImpact = maintenanceTasks[i].impact || maintenanceTasks[i].value || maintenanceTasks[i].score || 0;

    // skip tasks with invalid data
    if (taskHours <= 0 || taskImpact <= 0) {
      Log('backend', 'debug', 'domain', `solveKnapsack: skipping task ${i}, hours=${taskHours} impact=${taskImpact}`);
      continue;
    }

    // iterate capacity in REVERSE — this is the key trick for 0/1 knapsack
    // going forward would let us pick the same task multiple times (unbounded knapsack)
    for (let w = W; w >= taskHours; w--) {
      const impactWithTask = dp[w - taskHours] + taskImpact;
      if (impactWithTask > dp[w]) {
        dp[w] = impactWithTask;
        keep[i][w] = true;
      }
    }
  }

  // backtrack through the keep table to figure out which tasks we selected
  const selectedTasks = [];
  let remainingHours = W;

  for (let i = n - 1; i >= 0; i--) {
    if (keep[i][remainingHours]) {
      const hrs = Math.floor(maintenanceTasks[i].hours || maintenanceTasks[i].time || maintenanceTasks[i].weight || 0);
      selectedTasks.push({
        ...maintenanceTasks[i],
        hoursAllocated: hrs,
      });
      remainingHours -= hrs;
    }
  }

  selectedTasks.reverse(); // put them back in original order

  const maxImpact = dp[W];
  const hoursUsed = W - remainingHours;
  const elapsed = Date.now() - startTime;

  Log('backend', 'info', 'domain', 
    `solveKnapsack: done in ${elapsed}ms — maxImpact=${maxImpact}, hoursUsed=${hoursUsed}/${W}, selected ${selectedTasks.length}/${n} tasks`
  );

  return {
    maxImpact,
    hoursUsed,
    selectedTasks,
    tasksConsidered: n,
    computationTimeMs: elapsed,
  };
}

/**
 * runScheduler - the full pipeline
 * 
 * 1. Fetch depots + vehicles from the API (in parallel for speed)
 * 2. Parse out the tasks and figure out the total capacity
 * 3. Feed everything into the knapsack solver
 */
async function runScheduler() {
  Log('backend', 'info', 'domain', 'runScheduler: starting vehicle maintenance scheduling pipeline');

  try {
    // fetch both data sources in parallel — no reason to wait for one before the other
    const [depotList, vehicleList] = await Promise.all([fetchDepots(), fetchVehicles()]);

    let maintenanceTasks = [];
    let totalCapacity = 0;

    // parse depot data — the API response shape can vary so we handle a few cases
    if (Array.isArray(depotList)) {
      for (const depot of depotList) {
        const depotHours = depot.mechanicHours || depot.capacity || depot.hours || 0;
        totalCapacity += depotHours;

        // depots might have tasks nested inside them
        if (Array.isArray(depot.tasks)) {
          maintenanceTasks.push(...depot.tasks.map(t => ({ ...t, depotId: depot.id || depot._id })));
        }
        if (Array.isArray(depot.vehicles)) {
          maintenanceTasks.push(...depot.vehicles.map(v => ({ ...v, depotId: depot.id || depot._id })));
        }
      }
    }

    // if the vehicles endpoint gave us the task list directly, use that
    if (Array.isArray(vehicleList) && vehicleList.length > 0) {
      const parsedVehicleTasks = vehicleList.map(v => ({
        id: v.id || v._id || v.vehicleId,
        name: v.name || v.vehicleName || `Vehicle-${v.id}`,
        hours: v.hours || v.time || v.maintenanceHours || v.weight || 0,
        impact: v.impact || v.value || v.score || v.priority || 0,
        ...v,
      }));
      // only use vehicle tasks if we didn't already get tasks from depots
      if (maintenanceTasks.length === 0) maintenanceTasks = parsedVehicleTasks;
    }

    // fallback capacity if depots didn't have it explicitly
    if (totalCapacity === 0 && depotList.length > 0) {
      totalCapacity = depotList[0].totalMechanicHours || depotList[0].totalHours || 100;
    }

    Log('backend', 'info', 'domain', `runScheduler: parsed ${maintenanceTasks.length} tasks, totalCapacity=${totalCapacity}h`);

    // run the knapsack optimization
    const scheduleResult = solveKnapsack(maintenanceTasks, totalCapacity);

    Log('backend', 'info', 'domain', 'runScheduler: pipeline complete');

    return {
      success: true,
      data: {
        ...scheduleResult,
        totalCapacity,
        depotCount: depotList.length,
      },
    };
  } catch (err) {
    Log('backend', 'error', 'domain', `runScheduler: pipeline failed — ${err.message}`);
    throw err;
  }
}

module.exports = { fetchDepots, fetchVehicles, solveKnapsack, runScheduler };
