"use strict";

/**
 * adminFixWipedTotals — "Fix the totals" on /admin/wiped-data.
 *
 * The page sends ids only. Each document is read and judged again here, inside
 * the transaction that writes it, so a total can only ever become the number
 * of questions or learners that are really there. Nothing else is written.
 */

const {HttpsError} = require("firebase-functions/v2/https");
const {getFirestore} = require("firebase-admin/firestore");
const {requireAdminMfa} = require("./security/requireAdminMfa");
const {writeSecurityAudit, SECURITY_EVENTS, requestMetaFrom} = require("./security/securityAudit");

// The audit log cuts a value at 500 characters; 20 ids of 20 fit.
const MAX_IDS = 20;
const LANES = 5;

async function adminFixWipedTotalsHandler(request) {
  await requireAdminMfa(request);
  const {KINDS, totalsPatch} = await import("./shared/blankedDocs/blankedDocs.js");
  const kindName = String(request.data?.kind || "");
  const ids = request.data?.ids;
  if (!Object.hasOwn(KINDS, kindName)) {
    throw new HttpsError("invalid-argument", "kind must be quizzes or classes.");
  }
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_IDS ||
      !ids.every((id) => typeof id === "string" && /^[\w-]{1,128}$/.test(id))) {
    throw new HttpsError("invalid-argument", `ids must be 1 to ${MAX_IDS} document ids.`);
  }

  const db = getFirestore();
  const kind = KINDS[kindName];
  const result = {fixed: [], left: [], failed: []};
  const queue = [...new Set(ids)];
  await Promise.all(Array.from({length: LANES}, async () => {
    while (queue.length) {
      const id = queue.shift();
      const ref = db.collection(kind.collection || kindName).doc(id);
      try {
        const fixed = await db.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists) return false;
          const children = await tx.get(ref.collection(kind.child).select(...kind.fields));
          const patch = totalsPatch(kindName, snap.data(), children.docs.map((c) => c.data()));
          if (!patch) return false;
          tx.update(ref, patch);
          return true;
        });
        result[fixed ? "fixed" : "left"].push(id);
      } catch (err) {
        console.error("[wipedTotalsFix] could not fix", kindName, id, err?.message);
        result.failed.push(id);
      }
    }
  }));

  if (result.fixed.length) {
    await writeSecurityAudit({
      eventType: SECURITY_EVENTS.ADMIN_WIPED_TOTALS_FIXED,
      actorUid: request.auth.uid,
      outcome: result.failed.length ? "partial" : "success",
      metadata: {kind: kindName, ids: result.fixed.join(",")},
      ...requestMetaFrom(request),
    });
  }
  return result;
}

module.exports = {adminFixWipedTotalsHandler};
