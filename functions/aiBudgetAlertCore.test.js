/** Run: node functions/aiBudgetAlertCore.test.js */
const assert = require("node:assert/strict");
const {decideAiLimitAlert, buildAiLimitAlert} = require("./aiBudgetAlertCore");

const DEC31 = Date.UTC(2026, 11, 31, 6);
// The comparison aiCostTracking.evaluateBudget makes, without its Firestore.
const spend = (monthCostUsd, budgetUsd, more = {}) => ({
  enabled: true, monthCostUsd, budgetUsd, ratio: monthCostUsd / budgetUsd,
  overBudget: monthCostUsd >= budgetUsd,
  warning: monthCostUsd / budgetUsd >= 0.8 && monthCostUsd < budgetUsd,
  mode: "revenue_linked", revenueUsd: 10, reinvestRatio: 0.3, derivedBudgetUsd: budgetUsd,
  ...more,
});
const none = {level: null, tell: false};

// Quiet under the warning level, and where no limit is on.
assert.deepEqual(decideAiLimitAlert({}, spend(19.9, 25)), none);
assert.deepEqual(decideAiLimitAlert({}, {enabled: false}), none);
assert.deepEqual(decideAiLimitAlert(null, null), none);
assert.deepEqual(decideAiLimitAlert({}, spend(110, 300)), none, "past $100, but income holds the limit higher");

// Once for each level.
assert.deepEqual(decideAiLimitAlert({}, spend(20, 25)), {level: "close", tell: true});
assert.deepEqual(decideAiLimitAlert({closeToldUsd: 25}, spend(24, 25)), {level: "close", tell: false});
assert.deepEqual(decideAiLimitAlert({closeToldUsd: 25}, spend(25, 25)), {level: "reached", tell: true});
assert.deepEqual(decideAiLimitAlert({closeToldUsd: 25, reachedToldUsd: 25}, spend(26, 25)), {level: "reached", tell: false});

// Refused with a little left is reached. One refusal in a rush early in the month is not.
assert.deepEqual(decideAiLimitAlert({closeToldUsd: 25, refusedLimitUsd: 25}, spend(23.61, 25)), {level: "reached", tell: true});
assert.deepEqual(decideAiLimitAlert({refusedLimitUsd: 25}, spend(10, 25)), none);

// A raised limit takes the notice off, and can warn again.
const told = {level: "reached", closeToldUsd: 25, reachedToldUsd: 25, refusedLimitUsd: 25};
assert.deepEqual(decideAiLimitAlert(told, spend(25, 35)), none);
assert.deepEqual(decideAiLimitAlert(told, spend(28, 35)), {level: "close", tell: true});
assert.deepEqual(decideAiLimitAlert({...told, closeToldUsd: 35}, spend(35, 35)), {level: "reached", tell: true});
// Income lifting it a little with every payment does not warn again, nor does lowering it.
assert.deepEqual(decideAiLimitAlert(told, spend(25, 26)), {level: "close", tell: false});
assert.deepEqual(decideAiLimitAlert({closeToldUsd: 70}, spend(56, 60)), {level: "close", tell: false});
// A number an admin typed warns again at any rise, and not when it is lowered.
assert.deepEqual(decideAiLimitAlert(told, spend(25, 26, {mode: "admin"})), {level: "close", tell: true});
assert.deepEqual(decideAiLimitAlert({closeToldUsd: 35}, spend(25, 30, {mode: "admin"})), {level: "close", tell: false});

// The words.
const close = buildAiLimitAlert("close", spend(23.61, 25), DEC31);
assert.equal(close.title, "94% of this month's AI limit is used");
assert.equal(close.severity, "warning");
assert.match(close.lines.join("\n"), /\$23\.61 of \$25\.00/);
assert.match(close.lines.join("\n"), /stop for everyone until 1 January/);
assert.match(close.lines.join("\n"), /30% of this month's income/);

const reached = buildAiLimitAlert("reached", spend(25.1, 25), DEC31);
assert.equal(reached.severity, "critical");
assert.match(reached.lines.join("\n"), /resting until 1 January/);
const refused = buildAiLimitAlert("reached", spend(23.61, 25), DEC31);
assert.match(refused.lines.join("\n"), /too little for bigger work/);

assert.match(buildAiLimitAlert("close", spend(30, 35, {mode: "admin"}), DEC31).lines.join("\n"), /An admin typed this limit/);
assert.match(buildAiLimitAlert("close", spend(90, 100, {degraded: true}), DEC31).lines.join("\n"), /a fixed number/);
for (const message of [close, reached, refused]) {
  assert.match(message.lines.at(-1), /zedexams\.com\/admin\/ai-costs$/);
  assert.doesNotMatch(message.title + message.lines.join(""), /AI_[A-Z]+/, "no setting names from the code");
}

console.log("aiBudgetAlertCore: ok");
