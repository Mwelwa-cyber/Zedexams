/**
 * When an admin is told about the monthly AI limit, and what the message says.
 * Pure: monitoring/aiLimitAlert.js reads, sends and remembers.
 *
 * It judges the status the enforcing gate itself uses
 * (aiCostTracking.getBudgetStatus), never AI_MONTHLY_BUDGET_USD directly:
 * production runs a revenue-linked ceiling, and comparing spend with the fixed
 * figure stayed silent while AI was paused and claimed a pause when there was
 * none.
 */

const {aiRestsUntil} = require("./aiPause");

const LEVEL = Object.freeze({CLOSE: "close", REACHED: "reached"});
const TOLD_FIELD = Object.freeze({close: "closeToldUsd", reached: "reachedToldUsd"});
// The automatic limit creeps up with every payment, so it is news again only
// this much above the one already told about. A number an admin typed is news
// again at any rise.
const NEW_LIMIT_RATIO = 1.1;

function usd(n) {
  return `$${(Number(n) || 0).toFixed(2)}`;
}

/**
 * How close the site is now, and whether an admin still has to be told.
 *
 * A call refused at this limit counts as reached though the spend is under it:
 * each call is held at its dearest, so a long paper is refused with a dollar or
 * two left (31 December 2026: $23.61 of $25).
 *
 * @param {object} state  aiLimitAlerts/{month}: closeToldUsd, reachedToldUsd
 *   (the limit each message was about) and refusedLimitUsd
 * @param {object} status aiCostTracking.getBudgetStatus()
 * @return {{level: string|null, tell: boolean}}
 */
function decideAiLimitAlert(state, status) {
  if (!status || !status.enabled) return {level: null, tell: false};
  const limit = Number(status.budgetUsd) || 0;
  const refused = Number(state?.refusedLimitUsd || 0) >= limit;
  let level = null;
  if (status.overBudget || (status.warning && refused)) level = LEVEL.REACHED;
  else if (status.warning) level = LEVEL.CLOSE;
  if (!level) return {level, tell: false};
  const told = Number(state?.[TOLD_FIELD[level]] || 0);
  const raised = status.mode === "admin" ? limit > told : limit >= told * NEW_LIMIT_RATIO;
  return {level, tell: raised};
}

/** How the ceiling in force was set, in a sentence for the email. */
function describeCeiling(status) {
  if (status.mode === "admin") return "An admin typed this limit.";
  if (status.mode !== "revenue_linked" || status.degraded || !(Number(status.derivedBudgetUsd) > 0)) {
    return "This limit is a fixed number.";
  }
  const share = Math.round((Number(status.reinvestRatio) || 0) * 100);
  return `This is the automatic limit: ${share}% of this month's income, or the lowest limit if that is higher.`;
}

/** The message for one level: the title, lines and severity sendOpsAlert takes. */
function buildAiLimitAlert(level, status, now = Date.now()) {
  const pct = Math.floor((Number(status.ratio) || 0) * 100);
  const until = aiRestsUntil(now);
  const spent = `Spent this month: ${usd(status.monthCostUsd)} of ${usd(status.budgetUsd)}.`;
  const raise = "To raise it, type a higher limit on the AI costs page: https://zedexams.com/admin/ai-costs";
  if (level === LEVEL.REACHED) {
    return {
      severity: "critical",
      title: "This month's AI limit is reached",
      lines: [
        spent,
        status.overBudget ?
          `Everyone who asks the AI for something, teachers who have paid too, is told that it is resting until ${until}.` :
          `What is left is too little for bigger work, so some teachers, paid ones too, are told that the AI is resting until ${until}.`,
        describeCeiling(status),
        raise,
      ],
    };
  }
  return {
    severity: "warning",
    title: `${pct}% of this month's AI limit is used`,
    lines: [
      spent,
      `When it is all used, the AI tools stop for everyone until ${until}.`,
      describeCeiling(status),
      raise,
    ],
  };
}

module.exports = {LEVEL, TOLD_FIELD, decideAiLimitAlert, buildAiLimitAlert};
