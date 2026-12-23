const assert = require("node:assert");
const {buildBudgetAlert} = require("./aiBudgetAlertCore");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
}

// The comparison aiCostTracking.evaluateBudget makes, without its Firestore.
const spend = (monthCostUsd, budgetUsd) => ({
  enabled: true, monthCostUsd, budgetUsd, ratio: monthCostUsd / budgetUsd,
  overBudget: monthCostUsd >= budgetUsd,
  warning: monthCostUsd / budgetUsd >= 0.8 && monthCostUsd < budgetUsd,
});
const linked = {mode: "revenue_linked", revenueUsd: 10, reinvestRatio: 0.3, derivedBudgetUsd: 25};

const paused = buildBudgetAlert({...spend(25, 25), ...linked});
ok("spend at the $25 revenue-linked ceiling is reported as a pause", paused && paused.overBudget);
ok("it names the setting that raises this ceiling",
    /AI_BUDGET_FLOOR_USD/.test(paused.action) && !/AI_MONTHLY_BUDGET_USD/.test(paused.action));
ok("it says where the ceiling came from", /30% of this month's \$10\.00/.test(paused.source));

ok("spend past $100 is quiet while revenue holds the ceiling higher",
    buildBudgetAlert({...spend(110, 300), ...linked, derivedBudgetUsd: 300}) === null);
ok("80% is a warning, not a pause",
    buildBudgetAlert({...spend(20, 25), ...linked}).overBudget === false);

const degraded = buildBudgetAlert({...spend(100, 100), mode: "revenue_linked", revenueUsd: null, degraded: true});
ok("the fixed fallback names the fixed setting", /AI_MONTHLY_BUDGET_USD/.test(degraded.action));
ok("no ceiling, no email", buildBudgetAlert({enabled: false}) === null);

console.log(`✓ ${passed} aiBudgetAlertCore assertions passed.`);
