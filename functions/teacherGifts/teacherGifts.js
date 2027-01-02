"use strict";

/**
 * Giving a teacher extra papers.
 *
 * giveTeacherGift       the one way a gift is given, for server code. It checks
 *                       the teacher and the gift, and the same `giftId` twice
 *                       gives once. It does not ask who is calling.
 * adminGiveTeacherGift  the Gift button on a teacher's page in admin: admins
 *                       with their second sign-in step only, never to oneself,
 *                       and every gift goes into the activity log.
 *
 * Spending one is functions/teacherTools/usageMeter.js.
 */

const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {requireAdminMfa} = require("../security/requireAdminMfa");
const {isSelfTargeted} = require("../security/selfTargetGuardCore");
const {writeAuditLog} = require("../auditLog");
const {addGift, giftProblem, giftsForScreens, giftsLeft, readGifts} = require("./giftsCore");

/** Where the server keeps a teacher's gifts. firestore.rules lets no browser write it. */
const giftsRef = (db, uid) => db.doc(`usageMeters/${uid}`);

/**
 * @param {{uid: string, tool: string, count: number, giftId: string, from?: string}} gift
 *   giftId: made once for this gift, 8 to 80 letters, digits, - or _.
 *   from: who it is from, e.g. "admin".
 * @param {number} [nowMs]
 * @return {Promise<{given: boolean, left: number, gifts: object}>} given false:
 *   this gift had been given already.
 */
async function giveTeacherGift({uid, tool, count, giftId, from = "admin"}, nowMs = Date.now()) {
  const problem = giftProblem({tool, count, giftId});
  if (problem) throw new HttpsError("invalid-argument", problem);
  const db = getFirestore();
  const userRef = db.doc(`users/${uid}`);
  const ref = giftsRef(db, uid);
  return db.runTransaction(async (tx) => {
    const [userSnap, snap] = await Promise.all([tx.get(userRef), tx.get(ref)]);
    if (!userSnap.exists) throw new HttpsError("not-found", "This account no longer exists.");
    const user = userSnap.data() || {};
    if (user.role !== "teacher") {
      throw new HttpsError("failed-precondition", "Only a teacher can be given papers.");
    }
    if ((user.status || "active") !== "active") {
      throw new HttpsError("failed-precondition", "Restore this account before you give it papers.");
    }
    const gifts = readGifts(snap.exists ? (snap.data() || {}).gifts : null);
    const next = addGift(gifts, {giftId, tool, count, atMs: nowMs, from});
    const now = next || gifts;
    if (next) {
      tx.set(ref, {uid, gifts: next, giftsUpdatedAt: FieldValue.serverTimestamp()}, {merge: true});
      tx.update(userRef, {teacherGifts: giftsForScreens(next)});
    }
    return {given: Boolean(next), left: giftsLeft(now, tool), gifts: giftsForScreens(now)};
  });
}

async function adminGiveTeacherGiftHandler(request) {
  const actor = await requireAdminMfa(request);
  const {uid, tool, count, giftId} = request.data || {};
  if (typeof uid !== "string" || !uid || uid.includes("/")) {
    throw new HttpsError("invalid-argument", "Choose a teacher first.");
  }
  if (isSelfTargeted(actor.uid, uid)) {
    throw new HttpsError("permission-denied", "You can't give papers to yourself.");
  }
  const result = await giveTeacherGift({uid, tool, count, giftId, from: "admin"});
  if (result.given) {
    await writeAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email || null,
      action: "gift.give",
      targetType: "user",
      targetId: uid,
      before: {left: result.left - count},
      after: {left: result.left},
      metadata: {tool, count, giftId},
    });
  }
  return result;
}

const adminGiveTeacherGift = onCall(
    {maxInstances: 2, region: "us-central1", timeoutSeconds: 30},
    (request) => adminGiveTeacherGiftHandler(request),
);

module.exports = {adminGiveTeacherGift, adminGiveTeacherGiftHandler, giveTeacherGift, giftsRef};
