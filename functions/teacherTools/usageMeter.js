/**
 * Per-tool, per-month usage metering for the teacher tools.
 *
 * Separate from aiService.assertDailyLimit (which gates the chat / explain /
 * import surfaces). This module gates the teacher studio tools: monthly
 * per-tool quotas plus the plan's total daily generation cap, both tied to
 * the teacher's plan.
 *
 * Plan and limits are read once before the transaction; only the counters
 * are read transactionally. A plan change racing a generation call can
 * apply the old limits to that one call — accepted, same exposure as the
 * pre-existing monthly check.
 */

const {FieldValue, Timestamp, getFirestore} = require("firebase-admin/firestore");
const {HttpsError} = require("firebase-functions/v2/https");
// Plan ids, per-tool monthly limits, daily caps and legacy-id normalisation
// live in the dependency-free catalogue so the repo-root test suite covers them.
const {
  PLAN_LIMITS,
  PLAN_LABELS,
  DAILY_LIMITS,
  STARTER_KIND,
  STARTER_NAME,
  STARTER_PAPERS,
  STARTER_PERIOD,
  STARTER_DOWNLOAD_DAYS,
  teacherAllowance,
  starterAllUsed,
  normalizeTeacherPlan,
  isDailyCountedTool,
  isMaxOnlyTool,
  upgradeTargetFor,
} = require("./teacherPlans");
// Papers an admin gave this teacher (functions/teacherGifts).
const {
  giftDownloadsOpen,
  giftsForScreens,
  giftsLeft,
  readGifts,
  returnGift,
  spendGift,
} = require("../teacherGifts/giftsCore");

// Plural nouns teachers read in limit messages ("6 of 6 schemes of work").
// Anything not listed falls back to the tool id with spaces.
const TOOL_NOUNS = {
  lesson_plan: "lesson plans",
  worksheet: "worksheets",
  flashcards: "flashcard sets",
  quiz: "quizzes",
  rubric: "rubrics",
  scheme_of_work: "schemes of work",
  notes: "teacher notes",
  homework: "homework sets",
  lesson_activities: "lesson activity sets",
  assessment: "assessment papers",
  sba_task: "SBA tasks",
  exam_paper: "exam papers",
  diagram: "diagrams",
  slide_notes: "slide notes",
  slide_notes_images: "slide pictures",
  suggest_answer: "answer suggestions",
  revise_question: "question rewrites",
  revise_lesson_section: "lesson section rewrites",
};

function toolNoun(tool) {
  return TOOL_NOUNS[tool] || String(tool).replace(/_/g, " ");
}

// "test paper", for a limit of one.
const TOOL_NOUN_ONE = {
  lesson_plan: "lesson plan",
  scheme_of_work: "scheme of work",
  assessment: "assessment paper",
};
function toolNounOne(tool) {
  return TOOL_NOUN_ONE[tool] || toolNoun(tool);
}

// "1 January" — the first day of the next metering month, in UTC (the
// month key is UTC, so this is the day the counters start again).
function formatResetDay(date) {
  return date.toLocaleDateString("en-GB", {day: "numeric", month: "long", timeZone: "UTC"});
}

// Next 00:00 UTC — when the daily counter starts again (02:00 in Zambia).
function nextDailyReset(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1));
}

/**
 * The words a teacher reads when a limit stops a generation. Pure, so the
 * wording is unit-tested. It names the limit, how much was used and when it
 * starts again, and suggests upgrading ONLY when a higher plan raises that
 * limit (upgradeTargetFor) — a Pro teacher once read "Upgrade to continue"
 * when Pro had the same cap as Free, and took it for a failed payment.
 */
function quotaMessage({kind, tool, plan, used, limit, periodEnd, total = false, now = new Date()}) {
  const planLabel = PLAN_LABELS[plan] || plan;
  const target = upgradeTargetFor(plan, tool, kind === "daily" ? "daily" : "monthly");
  const targetLabel = target ? (PLAN_LABELS[target] || target) : "";
  if (kind === "daily") {
    const upgrade = target ?
      ` The ${targetLabel} plan lets you make ${DAILY_LIMITS[target]} a day.` : "";
    return {
      message:
        `You've made ${used} of ${limit} with AI today on the ` +
        `${planLabel} plan. The next day starts at 02:00.${upgrade}`,
      upgradeTo: target,
      resetsAt: nextDailyReset(now).toISOString(),
    };
  }
  const noun = toolNoun(tool);
  // The Free starter is counted once, so it has no day on which it starts
  // again: only a plan (or a K25 top-up) makes the next paper.
  if (total) {
    const upgrade = target ?
      ` The ${targetLabel} plan gives you ${PLAN_LIMITS[target][tool]} a month.` : "";
    return {
      message: (limit > 0 ?
        `You've made the ${limit === 1 ? toolNounOne(tool) : `${limit} ${noun}`} in your ${STARTER_NAME}. Your saved work is safe.` :
        `${noun.charAt(0).toUpperCase() + noun.slice(1)} are not part of the ${STARTER_NAME}.`) + upgrade,
      upgradeTo: target,
      resetsAt: null,
    };
  }
  const resetDay = formatResetDay(periodEnd);
  if (limit <= 0) {
    return {
      message: plan === "free" ?
        // Free makes nothing with AI, so the sentence says that and not
        // "schemes of work are not included", which reads as a missing tool.
        `Making ${noun} with AI needs a plan. Your saved work is safe.` +
        (target ? ` The ${targetLabel} plan gives you ${PLAN_LIMITS[target][tool]} a month.` : "") :
        `${noun.charAt(0).toUpperCase() + noun.slice(1)} are not included in ` +
        `the ${planLabel} plan.` +
        (target ? ` They are included in the ${targetLabel} plan.` : ""),
      upgradeTo: target,
      resetsAt: periodEnd.toISOString(),
    };
  }
  const upgrade = target ?
    ` The ${targetLabel} plan allows ${PLAN_LIMITS[target][tool]} a month.` : "";
  return {
    message:
      `You've used ${used} of your ${limit} ${noun} for this month on the ` +
      `${planLabel} plan. Your ${noun} allowance starts again on ` +
      `${resetDay}.${upgrade}`,
    upgradeTo: target,
    resetsAt: periodEnd.toISOString(),
  };
}

function yyyymm(d = new Date()) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}${m}`;
}

// UTC day key for the rolling daily counter — same convention as the
// month key above (Zambia is UTC+2, so the "day" rolls at 02:00 local;
// acceptable for a soft display meter, same property as the month edge).
function yyyymmdd(d = new Date()) {
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyymm(d)}${day}`;
}

function periodBounds(period) {
  const y = Number(period.slice(0, 4));
  const m = Number(period.slice(4, 6));
  return {
    start: new Date(Date.UTC(y, m - 1, 1)),
    end: new Date(Date.UTC(y, m, 1)),
  };
}

// Mirrors src/utils/permissions.js isSuperAdmin(). Kept inline so this
// module stays dependency-free for the functions bundle.
function isSuperAdminRole(role) {
  return role === "admin" || role === "superAdmin";
}

function millisOf(value) {
  if (value && typeof value.toDate === "function") return value.toDate().getTime();
  if (value && typeof value.toMillis === "function") return value.toMillis();
  return null;
}

/**
 * @return {Promise<{plan: string, isSuperAdmin: boolean, credits: number,
 *   starter: boolean, allowance: {limits: object, daily: number|null, total: boolean}}>}
 *   starter = the teacher is on the Free starter (counted papers, no days),
 *   not on an old 3-day trial. allowance = what may be made, see
 *   teacherAllowance in ./teacherPlans.js.
 */
async function getUserPlanContext(uid) {
  const {data, ...base} = await readPlanContext(uid);
  const trialKind = data.teacherTrialKind || null;
  return {
    ...base,
    starter: base.plan === "trial" && trialKind === STARTER_KIND,
    allowance: teacherAllowance(base.plan, {trialKind, createdAtMs: millisOf(data.createdAt)}),
  };
}

async function readPlanContext(uid) {
  const snap = await getFirestore().doc(`users/${uid}`).get();
  const data = snap.exists ? (snap.data() || {}) : {};
  const found = (ctx) => ({data, ...ctx});

  const credits = Math.max(0, Number(data.generationCredits || 0));

  // Super admins always get the highest tier so they can exercise every
  // tool without hitting per-month quotas during testing or moderation.
  // No expiry check — the role itself is the entitlement. They also skip
  // the daily cap (bulk content sessions would hit 30/day immediately).
  if (isSuperAdminRole(data.role)) {
    return found({plan: "max", isSuperAdmin: true, credits});
  }

  // Accepts canonical ids (pro/max) and the pre-2026-06 legacy ids
  // (individual/school) still present on older users docs.
  const plan = normalizeTeacherPlan(data.teacherPlan);

  // The free teacher trial (functions/teacherTrial/) — its own branch, own
  // expiry field, deliberately not folded into the pro/max check below: a
  // trial's teacherTrialEndsAt must never be confused with a
  // teacherPlanExpiresAt a real payment set (see teacherPlans.js comment on
  // PLAN_LIMITS.trial for the trial's own small allowance).
  //
  // A Free starter has NO end while papers are left. The end is written when
  // the last one is made (assertAndIncrement) and only closes its downloads.
  if (plan === "trial") {
    const exp = data.teacherTrialEndsAt;
    if (data.teacherTrialKind === STARTER_KIND && !exp) {
      return found({plan: "trial", isSuperAdmin: false, credits});
    }
    if (exp && typeof exp.toDate === "function" && exp.toDate() > new Date()) {
      return found({plan: "trial", isSuperAdmin: false, credits});
    }
    return found({plan: "free", isSuperAdmin: false, credits});
  }

  if (plan === "pro" || plan === "max") {
    // honour expiry if present
    const exp = data.teacherPlanExpiresAt;
    if (exp && typeof exp.toDate === "function" && exp.toDate() < new Date()) {
      return found({plan: "free", isSuperAdmin: false, credits});
    }
    return found({plan, isSuperAdmin: false, credits});
  }
  return found({plan: "free", isSuperAdmin: false, credits});
}

/** The gifts the server goes by. No browser can write this document. */
const giftsRefFor = (uid) => getFirestore().doc(`usageMeters/${uid}`);
const giftsIn = (snap) => readGifts(snap.exists ? (snap.data() || {}).gifts : null);

/** How many gifted papers of this kind the teacher still has. */
async function giftedPapersLeft(uid, tool) {
  return giftsLeft(giftsIn(await giftsRefFor(uid).get()), tool);
}

// Word and PDF downloads of a teacher's work are for the trial, Pro and Max
// plans (operator decision, 2026-12-21). Mirror of the client's
// src/engines/payment-engine/teacherDownloads.js; both resolve the plan with
// its expiry, so an ended plan or trial downloads nothing. Admins resolve to
// max above. Server-rendered downloads (assessment exports, library download
// tickets) call this before minting anything, so an old app build that has no
// client lock still cannot fetch the file.
//
// A Free starter downloads only the kinds of paper it can make (`tool`): it has
// no end date, so opening every download would give a teacher who keeps one
// paper back the whole Pro download feature for good.
//
// A gifted paper opens downloads of its own kind for GIFT_DOWNLOAD_DAYS after it
// is made, whatever the plan: a gift that cannot be printed is no gift.
const DOWNLOAD_PLANS = new Set(["trial", "pro", "max"]);

async function assertCanDownloadTeacherFiles(uid, tool = null) {
  const {plan, starter} = await getUserPlanContext(uid);
  const open = starter ?
    Object.prototype.hasOwnProperty.call(STARTER_PAPERS, String(tool)) :
    DOWNLOAD_PLANS.has(plan);
  if (!open && !(tool && giftDownloadsOpen(giftsIn(await giftsRefFor(uid).get()), tool, Date.now()))) {
    throw new HttpsError(
      "permission-denied",
      "Word and PDF downloads come with Pro. Your work is saved. Upgrade to Pro to download it.",
      {reason: "download-locked", plan},
    );
  }
  return plan;
}

// The Zed AI question writer (generateQuizQuestions, the Assessment Studio's
// AI panel), the AI paper maker (generateAssessment) and Capture class list
// (extractClassListPages) are for trial, Pro and Max teachers (operator
// decision, 2026-12-21). Free teachers, and ended plans, can still type their own
// questions and preview the paper. Admins resolve to max above.
//
// `allowCredit` is for metered tools only (the paper maker): a K25 top-up is
// sold as one extra generation on any tool, so a teacher holding one passes,
// and assertAndIncrement then spends it. Never set it for an unmetered tool:
// nothing would spend the credit.
//
// With `tool` named as well, a gifted paper of that kind passes the same way.
//
// A Free starter passes for a metered tool only, where assertAndIncrement
// counts the paper. The unmetered tools have no count to stop at, and a starter
// has no end date, so they need Pro.
async function assertPaidTeacherPlan(uid, message, {allowCredit = false, tool = null} = {}) {
  const {plan, credits, starter} = await getUserPlanContext(uid);
  const planOpens = starter ? allowCredit : DOWNLOAD_PLANS.has(plan);
  const paidForAlready = !planOpens && allowCredit &&
    (credits > 0 || (tool && await giftedPapersLeft(uid, tool) > 0));
  if (!planOpens && !paidForAlready) {
    throw new HttpsError(
      "permission-denied",
      message || "Zed AI questions come with Pro. You can still type your own questions and preview the paper.",
      {reason: "ai-locked", plan},
    );
  }
  return plan;
}

async function getUserTeacherPlan(uid) {
  return (await getUserPlanContext(uid)).plan;
}

/** Both copies of a teacher's gifts, in the caller's transaction. */
function writeGifts(tx, {giftsRef, userRef, userSnap}, gifts) {
  tx.set(giftsRef, {gifts, giftsUpdatedAt: FieldValue.serverTimestamp()}, {merge: true});
  if (userSnap.exists) tx.update(userRef, {teacherGifts: giftsForScreens(gifts)});
}

/**
 * Atomically increments the user's counter for `tool` in the current period,
 * but only if the limit has not been reached. Throws HttpsError on quota.
 * Returns `{ plan, used, limit, period }` on success, with `usedCredit` or
 * `usedGift` when a bought or a gifted paper paid for it. A gifted paper is
 * whole even on Free, so a generator never shortens one.
 */
async function assertAndIncrement(uid, tool) {
  // Use `in` so that registered tools whose free-plan limit is 0
  // (e.g. scheme_of_work) are still recognised as known tools.
  if (!(tool in PLAN_LIMITS.free)) {
    throw new HttpsError("invalid-argument", `Unknown tool: ${tool}`);
  }
  const {plan, isSuperAdmin, starter, allowance} = await getUserPlanContext(uid);
  // The Free starter has one counter for good; every plan counts by the month.
  const {start, end} = periodBounds(yyyymm());
  const period = starter ? STARTER_PERIOD : yyyymm();
  const limit = allowance.limits[tool];
  const dailyLimit = allowance.daily;
  // Micro tools (suggest_answer, revise_question, slide_notes_images) have
  // monthly allowances far above the daily cap and don't count against it.
  const countsDaily = isDailyCountedTool(tool);

  const meterRef = getFirestore().doc(`usageMeters/${uid}/periods/${period}`);
  const userRef = getFirestore().doc(`users/${uid}`);
  const giftsRef = giftsRefFor(uid);

  const result = await getFirestore().runTransaction(async (tx) => {
    // Every read must happen before any write (Firestore tx rule). The user
    // doc is read transactionally so a top-up credit is consumed atomically —
    // two racing generations can't spend the same credit twice.
    const [snap, userSnap, giftSnap] = await Promise.all([tx.get(meterRef), tx.get(userRef), tx.get(giftsRef)]);
    const existing = snap.exists ? (snap.data() || {}) : {};
    const counters = existing.counters || {};
    const used = Number(counters[tool] || 0);
    const credits = Math.max(0, Number((userSnap.exists ? userSnap.data() : null)?.generationCredits || 0));

    // Rolling daily counter ({date, count}) — backs the "Daily cap of
    // 2/10/30 generations" sold on /pricing and the dashboard widget's
    // "Today: N of M". Resets implicitly when the stored date no longer
    // matches today. Super admins skip the gate, but their daily-counted
    // generations still increment so the widget stays truthful.
    const dayKey = yyyymmdd();
    const prevDaily = existing.daily || {};
    const todayUsed = prevDaily.date === dayKey ? Number(prevDaily.count || 0) : 0;

    const monthlyBlocked = used >= limit;
    const dailyBlocked = countsDaily && !isSuperAdmin && dailyLimit !== null && todayUsed >= dailyLimit;

    // A gifted paper is spent the way a bought one is (below), and before it: it
    // is for this tool only, so the credit keeps for another. The plan's own
    // papers always go first, so a gift never goes to waste.
    const gifts = giftsIn(giftSnap);
    if ((monthlyBlocked || dailyBlocked) && !isSuperAdmin && giftsLeft(gifts, tool) > 0) {
      const next = spendGift(gifts, tool, Date.now());
      writeGifts(tx, {giftsRef, userRef, userSnap}, next);
      return {used, limit, plan, period, usedGift: true, giftsRemaining: giftsLeft(next, tool)};
    }

    // A purchased top-up credit (K25, one extra generation, any tool) covers
    // EITHER cap. Spend it only when the teacher would otherwise be blocked,
    // so a credit is never wasted on a within-quota generation. It buys one
    // bonus run without touching the plan counters (the plan meter stays at
    // its cap; the bonus lives only as the spent credit).
    if ((monthlyBlocked || dailyBlocked) && credits > 0 && !isSuperAdmin) {
      tx.update(userRef, {
        generationCredits: FieldValue.increment(-1),
        generationCreditsUpdatedAt: FieldValue.serverTimestamp(),
      });
      return {used, limit, plan, period, usedCredit: true, creditsRemaining: credits - 1};
    }

    if (monthlyBlocked) {
      // Exam Paper is a Max-only studio: Free/Pro get at most a single
      // monthly taster, then must upgrade to Max (not Pro). The structured
      // `details.reason` lets the client open the "Upgrade to Max" paywall
      // rather than the generic one.
      const maxOnly = isMaxOnlyTool(tool) && plan !== "max";
      const {message, upgradeTo, resetsAt} = quotaMessage({
        kind: "monthly", tool, plan, used, limit, periodEnd: end, total: allowance.total,
      });
      throw new HttpsError("failed-precondition", message, {
        reason: maxOnly ? "max-only" : "monthly-limit",
        tool,
        plan,
        used,
        limit,
        upgradeTo,
        resetsAt,
        // Counted once (Free starter): the client must not promise a new month.
        ...(allowance.total ? {total: true} : {}),
      });
    }

    if (dailyBlocked) {
      const {message, upgradeTo, resetsAt} = quotaMessage({
        kind: "daily", tool, plan, used: todayUsed, limit: dailyLimit, periodEnd: end,
      });
      throw new HttpsError("failed-precondition", message, {
        reason: "daily-cap",
        tool,
        plan,
        used: todayUsed,
        limit: dailyLimit,
        upgradeTo,
        resetsAt,
      });
    }

    const next = {
      uid,
      periodStart: starter ? null : Timestamp.fromDate(start),
      periodEnd: starter ? null : Timestamp.fromDate(end),
      plan,
      counters: {...counters, [tool]: used + 1},
      limits: allowance.limits,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (countsDaily) {
      // Omitted for micro tools — {merge:true} preserves the existing value.
      next.daily = {date: dayKey, count: todayUsed + 1};
    }
    tx.set(meterRef, next, {merge: true});
    // The last starter paper: from now its downloads stay open for
    // STARTER_DOWNLOAD_DAYS, then the teacher is on Free. Written with the
    // count, so the two can never disagree.
    if (starter && starterAllUsed(next.counters) && !(userSnap.data() || {}).teacherTrialEndsAt) {
      tx.update(userRef, {
        teacherTrialEndsAt: Timestamp.fromDate(
            new Date(Date.now() + STARTER_DOWNLOAD_DAYS * 24 * 60 * 60 * 1000)),
      });
    }
    return {used: used + 1, limit, plan, period};
  });

  // Nudge the teacher once when they cross 80% of a tool's monthly quota
  // (finite limits only; super admins are uncapped). Best-effort — never let a
  // notification failure affect the metered generation.
  try {
    if (!isSuperAdmin && !starter && Number.isFinite(limit) && limit > 0 && !result.usedCredit && !result.usedGift) {
      const threshold = Math.ceil(limit * 0.8);
      if (result.used >= threshold && result.used - 1 < threshold && result.used < limit) {
        const {createNotification} = require("../notifications/createNotification");
        // Only point at /pricing when a higher plan raises this limit.
        const target = upgradeTargetFor(plan, tool, "monthly");
        await createNotification({
          uid,
          category: "account",
          type: "ai_limit_warning",
          title: "You're close to your monthly limit",
          body: `You've used ${result.used} of your ${limit} ${toolNoun(tool)} for this month on the ${PLAN_LABELS[plan] || plan} plan.`,
          priority: "medium",
          icon: "user-circle",
          ...(target ? {action: {label: "See plans", url: "/pricing"}} : {}),
          dedupeKey: `ai-limit-${tool}-${period}`,
          source: "usage-meter",
        });
      }
    }
  } catch (err) {
    console.warn("[usageMeter] AI-limit notification failed", (err && err.message) || err);
  }

  return result;
}

/**
 * Refund a generation credit or roll back a monthly-counter increment that
 * was consumed by assertAndIncrement when the generation subsequently failed
 * with a hard throw (no usable output returned to the user).
 *
 * Must ONLY be called when a usageResult was returned by assertAndIncrement
 * (i.e. the gate was passed). The `flagged` path in the runners (validation
 * failed but an exam paper / assessment was still returned) must NOT call this —
 * only a true throw from the AI call qualifies.
 *
 * Safety contract:
 *  - Best-effort: never throws over the original error (callers must
 *    wrap in their own try/catch and rethrow the original).
 *  - Idempotent enough: re-crediting an already-correct balance is
 *    harmless (the original error is still surfaced to the user).
 *  - Super admins skip both the gate and the refund (their daily-counted
 *    generations do still increment the display counter, but there's no
 *    limit to enforce so no rollback makes sense).
 *
 * @param {string} uid
 * @param {{ usedCredit?: boolean, usedGift?: boolean, period?: string, plan?: string }} usageResult
 *   The object returned by assertAndIncrement.
 * @param {string} tool  The tool key passed to assertAndIncrement.
 */
async function refundGeneration(uid, usageResult, tool) {
  if (!usageResult || !uid || !tool) return;
  // Super-admin path: assertAndIncrement increments the display counter for
  // them but they have no hard cap and no purchased credits — nothing to refund.
  if (usageResult.plan === "max" && usageResult.used !== undefined) {
    // Detect super-admin by checking the user doc directly (same as meter does).
    try {
      const snap = await getFirestore().doc(`users/${uid}`).get();
      if (snap.exists && isSuperAdminRole(snap.data()?.role)) return;
    } catch (_) {
      // If we can't read the doc, proceed with normal refund logic.
    }
  }

  if (usageResult.usedGift) {
    const userRef = getFirestore().doc(`users/${uid}`);
    const giftsRef = giftsRefFor(uid);
    try {
      await getFirestore().runTransaction(async (tx) => {
        const [giftSnap, userSnap] = await Promise.all([tx.get(giftsRef), tx.get(userRef)]);
        writeGifts(tx, {giftsRef, userRef, userSnap}, returnGift(giftsIn(giftSnap), tool));
      });
    } catch (err) {
      console.error("[usageMeter] refundGeneration: gift not put back", {uid, tool, err});
    }
  } else if (usageResult.usedCredit) {
    // A purchased K25 credit was spent. Return it atomically.
    try {
      await getFirestore().doc(`users/${uid}`).update({
        generationCredits: FieldValue.increment(1),
        generationCreditsUpdatedAt: FieldValue.serverTimestamp(),
      });
    } catch (err) {
      console.error("[usageMeter] refundGeneration: credit refund failed", {uid, tool, err});
    }
  } else if (usageResult.period && usageResult.plan) {
    // A free/pro/max plan counter was incremented. Roll it back.
    const period = usageResult.period;
    const meterRef = getFirestore().doc(`usageMeters/${uid}/periods/${period}`);
    try {
      const isStarter = period === STARTER_PERIOD;
      const userRef = getFirestore().doc(`users/${uid}`);
      await getFirestore().runTransaction(async (tx) => {
        const [snap, userSnap] = await Promise.all([
          tx.get(meterRef),
          isStarter ? tx.get(userRef) : Promise.resolve(null),
        ]);
        if (!snap.exists) return; // meter doc gone — nothing to roll back
        const counters = (snap.data() || {}).counters || {};
        const current = Number(counters[tool] || 0);
        if (current <= 0) return; // already at 0, don't go negative
        tx.update(meterRef, {
          [`counters.${tool}`]: FieldValue.increment(-1),
          updatedAt: FieldValue.serverTimestamp(),
        });
        // A starter paper that failed is given back, so the starter is not
        // over after all: take off the end its last paper had set.
        if (isStarter && starterAllUsed(counters) &&
            !starterAllUsed({...counters, [tool]: current - 1})) {
          const user = (userSnap && userSnap.exists && userSnap.data()) || {};
          if (user.teacherPlan === "trial" && user.teacherTrialKind === STARTER_KIND) {
            tx.update(userRef, {teacherTrialEndsAt: null});
          }
        }
        // Also roll back the daily counter if this tool counts daily and
        // the stored date still matches today (don't touch a different day).
        if (isDailyCountedTool(tool)) {
          const daily = (snap.data() || {}).daily || {};
          if (daily.date === yyyymmdd() && Number(daily.count || 0) > 0) {
            tx.update(meterRef, {
              "daily.count": FieldValue.increment(-1),
            });
          }
        }
      });
    } catch (err) {
      console.error("[usageMeter] refundGeneration: counter rollback failed", {uid, tool, period, err});
    }
  }
}

module.exports = {
  PLAN_LIMITS,
  quotaMessage,
  yyyymm,
  getUserTeacherPlan,
  getUserPlanContext,
  assertCanDownloadTeacherFiles,
  assertPaidTeacherPlan,
  DOWNLOAD_PLANS,
  assertAndIncrement,
  giftedPapersLeft,
  refundGeneration,
};
