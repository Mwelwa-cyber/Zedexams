/**
 * functions/plans.js
 *
 * Server-authoritative subscription pricing for the payment pipeline.
 *
 * IMPORTANT: keep this in sync with src/engines/payment-engine/subscriptionConfig.js's
 * PLANS (same ids, prices, durations). The client copy drives what the
 * learner *sees*; THIS copy is the source of truth for the amount we
 * actually charge through Lenco — the initiate callable resolves the
 * price here and never trusts a client-supplied amount. (Same client/
 * server-mirror discipline as the CBC curriculum lists.)
 *
 * `free` is intentionally omitted: it is not purchasable.
 */

const PLANS = {
  // ── The learner unlock ladder (src/config/plans.js) ────────────────────
  // Four rungs from airtime-sized to term-sized, plus a seasonal exam rung.
  // `weekly` and `monthly` predate the ladder and are its middle two rungs;
  // the other three were added with it. Every rung's `checkoutPlanId` must
  // resolve here — test:plans-ladder fails the build otherwise, because a
  // rung that cannot be paid for is a button that takes money nowhere.
  day_pass: {id: "day_pass", name: "Day pass", priceZMW: 7, durationDays: 1},
  weekly: {id: "weekly", name: "Weekly", priceZMW: 15, durationDays: 7},
  monthly: {id: "monthly", name: "Monthly", priceZMW: 50, durationDays: 30},
  // "4 months" as sold; 120 days as charged. School fees are budgeted per
  // term, which is why this is the highlighted rung rather than monthly.
  term_pass: {id: "term_pass", name: "Term Pass", priceZMW: 120, durationDays: 120},
  // Sold only between 1 September and 30 November (the ladder enforces the
  // window client-side). 90 days from purchase carries a 1 September buyer
  // past the October ECZ papers, which is what "until the exam" promises.
  exam_pass: {id: "exam_pass", name: "Exam Pass", priceZMW: 99, durationDays: 90},

  // Off sale since 2026-12-24 (owner): the pack opened exactly what `monthly`
  // opens, for K25 more. Kept so an old payment, invoice or running
  // subscription still resolves; `retired` is what refuses a new purchase.
  grade7_monthly: {id: "grade7_monthly", name: "Grade 7 ECZ Pack · Monthly", priceZMW: 75, durationDays: 30, retired: true},
  grade7_termly: {id: "grade7_termly", name: "Grade 7 ECZ Pack · Termly", priceZMW: 200, durationDays: 90, retired: true},
  grade12_monthly: {id: "grade12_monthly", name: "Grade 12 ECZ Pack", priceZMW: 150, durationDays: 30},

  full_platform_termly: {id: "full_platform_termly", name: "Full Platform", priceZMW: 200, durationDays: 90},
  single_subject_monthly: {id: "single_subject_monthly", name: "Single Subject", priceZMW: 30, durationDays: 30},

  pro_monthly: {id: "pro_monthly", name: "Pro · Monthly", priceZMW: 59, durationDays: 30},
  pro_yearly: {id: "pro_yearly", name: "Pro · Yearly", priceZMW: 590, durationDays: 365},
  max_monthly: {id: "max_monthly", name: "Max · Monthly", priceZMW: 149, durationDays: 30},
  max_yearly: {id: "max_yearly", name: "Max · Yearly", priceZMW: 1490, durationDays: 365},

  // ── Pay-per-generation top-up ──────────────────────────────────────────
  // Not a subscription: a one-off K25 purchase that grants ONE extra
  // generation usable on ANY metered teacher tool. `kind: "topup"` makes
  // subscriptionActivation grant a `generationCredits` credit instead of
  // flipping the plan/expiry (it has no durationDays). Sold from the paywall
  // the moment a teacher hits a monthly or daily cap.
  topup_generation: {id: "topup_generation", name: "Extra generation (top-up)", priceZMW: 25, kind: "topup", credits: 1},
};

function getPlan(planId) {
  return PLANS[planId] || null;
}

/** What a new purchase of a retired plan is told, or null when it is on sale. */
function retiredPlanMessage(plan) {
  if (!plan || !plan.retired) return null;
  return `The Grade 7 pack is no longer sold. Monthly is K${PLANS.monthly.priceZMW} and opens the same things. ` +
    "Please refresh the page and choose Monthly.";
}

module.exports = {PLANS, getPlan, retiredPlanMessage};
