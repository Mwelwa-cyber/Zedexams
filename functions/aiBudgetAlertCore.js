/**
 * What the daily AI budget warning says, and whether it is sent.
 *
 * Pure, so it runs under plain node. It reads the status the enforcing gate
 * itself uses (aiCostTracking.getBudgetStatus), never AI_MONTHLY_BUDGET_USD
 * directly: production runs a revenue-linked ceiling, and comparing spend with
 * the fixed figure stayed silent while AI was paused and claimed a pause when
 * there was none.
 */

function usd(n) {
  return `$${(Number(n) || 0).toFixed(2)}`;
}

/**
 * How the ceiling in force was set, in a sentence for the email. The
 * revenue-linked mode falls back to the fixed figure when revenue cannot be
 * read (`degraded`) or the derived ceiling is $0.
 */
function describeCeiling(status) {
  if (status.mode !== "revenue_linked") {
    return {
      source: "fixed, from AI_MONTHLY_BUDGET_USD",
      raise: "raises AI_MONTHLY_BUDGET_USD",
    };
  }
  if (status.degraded || !(Number(status.derivedBudgetUsd) > 0)) {
    return {
      source: "fixed fallback, from AI_MONTHLY_BUDGET_USD",
      raise: "raises AI_MONTHLY_BUDGET_USD",
    };
  }
  const share = Math.round((Number(status.reinvestRatio) || 0) * 100);
  return {
    source: `linked to revenue: ${share}% of this month's ${usd(status.revenueUsd)}, ` +
      "or AI_BUDGET_FLOOR_USD if that is higher",
    raise: "raises AI_BUDGET_FLOOR_USD (more revenue this month also lifts it)",
  };
}

/** Returns null when there is nothing to warn about. */
function buildBudgetAlert(status) {
  if (!status || !status.enabled) return null;
  if (!status.warning && !status.overBudget) return null;
  const pct = Math.round(status.ratio * 100);
  const {source, raise} = describeCeiling(status);
  return {
    overBudget: status.overBudget === true,
    pct,
    monthCostUsd: status.monthCostUsd,
    budgetUsd: status.budgetUsd,
    headline: status.overBudget ?
      "AI monthly budget REACHED — app AI calls are now paused" :
      `AI monthly budget at ${pct}% — heads up`,
    source,
    action: status.overBudget ?
      `App-side AI features are paused until next month or until an admin ${raise}.` :
      "No action needed yet — this is an early warning.",
  };
}

module.exports = {buildBudgetAlert};
