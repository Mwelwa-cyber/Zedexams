"use strict";

/**
 * setAiMonthlyLimit — an admin changes the monthly AI limit on /admin/ai-costs.
 *
 * `limitUsd` a whole number: that is the limit, every month, until it is
 * changed. `limitUsd: null`: back to the automatic rule. A limit is always on,
 * so going back is refused where the automatic rule has none.
 *
 * A higher limit can cost real money, so a number more than twice the present
 * limit is taken only with the same number typed a second time
 * (`typedAgainUsd`). Every change goes into adminAuditLogs.
 */

const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {requireAdminMfa} = require("./security/requireAdminMfa");
const {writeAuditLog} = require("./auditLog");
const {getAutomaticBudgetStatus, forgetAdminLimit} = require("./aiCostTracking");
const {checkAiLimit} = require("./monitoring/aiLimitAlert");
const {LIMIT_DOC, storedLimitUsd, limitProblem, isBigJump} = require("./aiMonthlyLimitCore");

async function setAiMonthlyLimitHandler(request) {
  const actor = await requireAdminMfa(request);
  const {limitUsd, typedAgainUsd = null} = request.data || {};
  const automatic = limitUsd === null;
  const problem = automatic ? "" : limitProblem(limitUsd);
  if (problem) throw new HttpsError("invalid-argument", problem);

  const automaticUsd = (await getAutomaticBudgetStatus()).budgetUsd;
  if (automatic && !(automaticUsd > 0)) {
    throw new HttpsError("failed-precondition", "There is no automatic limit to go back to.");
  }

  const db = getFirestore();
  const ref = db.collection("settings").doc(LIMIT_DOC);
  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const was = storedLimitUsd(snap.exists ? snap.data() : null);
    if (was === limitUsd) return {changed: false, was};
    // Judged here, against the limit in force now: another admin may have
    // changed it since this page was opened.
    if (!automatic && isBigJump(was || automaticUsd, limitUsd) && typedAgainUsd !== limitUsd) {
      throw new HttpsError(
          "failed-precondition",
          "That is more than twice the limit now. Type it a second time to be sure.",
      );
    }
    tx.set(ref, {
      limitUsd,
      setAt: FieldValue.serverTimestamp(),
      setBy: actor.uid,
      setByEmail: actor.email || null,
    });
    return {changed: true, was};
  });
  forgetAdminLimit();
  if (!outcome.changed) return {changed: false, limitUsd};
  // "Needs you today" says the limit is nearly used: judge it by the new one now.
  // Any message about it is sent by the five-minute watch.
  await checkAiLimit({tell: false})
      .catch((err) => console.warn("[aiMonthlyLimit] notice not updated", err?.message || err));

  await writeAuditLog({
    actorUid: actor.uid,
    actorEmail: actor.email || null,
    action: "ai.limit_change",
    targetType: "settings",
    targetId: LIMIT_DOC,
    before: {limitUsd: outcome.was || automaticUsd, automatic: !outcome.was},
    after: {limitUsd: limitUsd || automaticUsd, automatic},
  });
  return {changed: true, limitUsd};
}

const setAiMonthlyLimit = onCall(
    {maxInstances: 2, region: "us-central1", timeoutSeconds: 30},
    (request) => setAiMonthlyLimitHandler(request),
);

module.exports = {setAiMonthlyLimit, setAiMonthlyLimitHandler};
