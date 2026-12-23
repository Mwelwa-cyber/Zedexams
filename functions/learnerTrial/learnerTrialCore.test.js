/**
 * Node test for functions/learnerTrial/learnerTrialCore.js — the opt-in
 * learner free trial's pure decisions.
 *
 * Run: node functions/learnerTrial/learnerTrialCore.test.js
 */

"use strict";

const assert = require("node:assert");
const {
  LEARNER_TRIAL_DAYS,
  resolveLearnerTrialEligibility,
  resolveLearnerTrialActivation,
  hasActiveLearnerTrial,
} = require("./learnerTrialCore");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`  ok — ${name}`);
}

const NOW = new Date("2026-12-20T07:15:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const ts = (ms) => ({toMillis: () => ms});

ok("the learner trial is one day", LEARNER_TRIAL_DAYS === 1);

ok("a new learner is eligible", resolveLearnerTrialEligibility({role: "learner"}).eligible === true);
ok("the legacy 'student' role is eligible", resolveLearnerTrialEligibility({role: "student"}).eligible === true);
ok("a teacher is not", resolveLearnerTrialEligibility({role: "teacher"}).reason === "not-a-learner");
ok("no profile is not", resolveLearnerTrialEligibility(null).reason === "no-profile");
for (const grade of ["4", "5", "6", 5]) {
  ok(`a learner in Grade ${JSON.stringify(grade)}, not open yet, is not`,
      resolveLearnerTrialEligibility({role: "learner", grade}).reason === "grade-not-open");
}
ok("Grade 7 is eligible, stored as text or a number",
    resolveLearnerTrialEligibility({role: "learner", grade: "7"}).eligible === true &&
    resolveLearnerTrialEligibility({role: "learner", grade: 7}).eligible === true);
ok("a profile with no grade yet is eligible",
    resolveLearnerTrialEligibility({role: "learner", grade: ""}).eligible === true &&
    resolveLearnerTrialEligibility({role: "learner", grade: null}).eligible === true);
ok("a learner who already started a trial is not",
    resolveLearnerTrialEligibility({role: "learner", learnerTrialStartedAt: ts(NOW.getTime() - 5 * DAY_MS)}).reason === "trial-already-used");
ok("a learner who has paid before is not",
    resolveLearnerTrialEligibility({role: "learner", subscriptionExpiry: ts(NOW.getTime() - DAY_MS)}).reason === "previously-paid");
ok("a lifetime grant is not",
    resolveLearnerTrialEligibility({role: "learner", subscriptionLifetime: true}).reason === "previously-paid");
ok("a free subscriptionPlan does not count as paid",
    resolveLearnerTrialEligibility({role: "learner", subscriptionPlan: "free"}).eligible === true);

{
  const r = resolveLearnerTrialActivation({role: "learner"}, NOW);
  ok("activation grants a trial ending one day after the tap",
      r.outcome === "granted" && r.learnerTrialEndsAtMs === NOW.getTime() + DAY_MS);
}
{
  const r = resolveLearnerTrialActivation({role: "learner", grade: "5"}, NOW);
  ok("activation is refused for a grade not open yet", r.outcome === "ineligible" && r.reason === "grade-not-open");
}
{
  const live = {role: "learner", grade: "5", learnerTrialStartedAt: ts(NOW.getTime() - 3600000), learnerTrialEndsAt: ts(NOW.getTime() + 3600000)};
  ok("a trial already running keeps running, whatever the grade",
      resolveLearnerTrialActivation(live, NOW).outcome === "already-active");
}
{
  const live = {role: "learner", learnerTrialStartedAt: ts(NOW.getTime() - 3600000), learnerTrialEndsAt: ts(NOW.getTime() + 3600000)};
  const r = resolveLearnerTrialActivation(live, NOW);
  ok("a second tap during the trial returns the same end, not a new trial",
      r.outcome === "already-active" && r.learnerTrialEndsAtMs === NOW.getTime() + 3600000);
}
{
  const ended = {role: "learner", learnerTrialStartedAt: ts(NOW.getTime() - 2 * DAY_MS), learnerTrialEndsAt: ts(NOW.getTime() - DAY_MS)};
  const r = resolveLearnerTrialActivation(ended, NOW);
  ok("a tap after the trial ended is refused", r.outcome === "ineligible" && r.reason === "trial-already-used");
}

ok("a live trial counts as access",
    hasActiveLearnerTrial({learnerTrialEndsAt: ts(NOW.getTime() + 1)}, NOW.getTime()) === true);
ok("an ended trial does not",
    hasActiveLearnerTrial({learnerTrialEndsAt: ts(NOW.getTime() - 1)}, NOW.getTime()) === false);
ok("no trial does not", hasActiveLearnerTrial({role: "learner"}, NOW.getTime()) === false);

console.log(`\nlearnerTrialCore: ${passed} tests passed`);
