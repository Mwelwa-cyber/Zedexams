"use strict";

/**
 * teacherTrialOnUserCreatedHandler — OFFERS the Free starter (until 2026-12-27
 * the 3-day free trial) once, on the creation of users/{uid}.
 *
 * Until 2026-12-20 this granted the trial itself (teacherPlan 'trial' plus a
 * 3-day teacherTrialEndsAt) the moment the account was made, so a teacher's
 * trial started without them choosing it. Operator decision, 2026-12-20: the
 * trial is opt-in. This trigger now only stamps
 * users/{uid}.teacherTrialOffer = {status: 'available', ...}, the same marker
 * the existing-teacher backfill writes, and the dashboard card's "Start free
 * trial" (activateExistingTeacherTrialOffer) starts it on the tap.
 * Teachers already mid-trial are untouched.
 *
 * Only the HANDLER BODY lives here; the trigger is built in
 * functions/index.js (`onDocumentCreated({document: "users/{uid}", region:
 * "africa-south1", ...}, ...)`) so its region/timeout stay inside the
 * Phase 5 manifest guard (test:functions-manifest) — see the comment there
 * for why. Same document path as guardianConsent/onUserCreated.js; Cloud
 * Functions runs both triggers independently, so this needed no changes to
 * the age-bootstrap trigger and vice versa.
 *
 * Written with the admin SDK from a trigger, never from the client: the
 * users create rule (firestore.rules) pins teacherPlan / teacherTrialEndsAt /
 * teacherTrialStartedAt to null on the signup setDoc, exactly like it already
 * pins teacherPlan / teacherPlanExpiresAt for a paid grant — a client cannot
 * mint its own trial (or backdate/extend one) by crafting the create payload.
 *
 * Failure posture: a throw here means a teacher account with no trial
 * granted — resolveTeacherPlan already treats that as Free, which is exactly
 * where the account would have started without this trigger. A missed grant
 * degrades to "no trial", never to an unintended one.
 */

const {FieldValue, getFirestore} = require("firebase-admin/firestore");

const {STARTER_ONE_PER_SCHOOL} = require("../teacherTools/teacherPlans");
const {
  EXISTING_TEACHER_OFFER_SOURCE,
  TEACHER_TRIAL_OFFER_STATUS,
  resolveTeacherTrialGrant,
  schoolTrialKey,
} = require("./teacherTrialCore");

/**
 * Has another teacher account at this school already had the free trial?
 * Always false while STARTER_ONE_PER_SCHOOL is off (every teacher gets one).
 * Matches on users.teacherTrialSchoolKey, which this trigger stamps on every
 * trial it grants. Trials granted before that stamp existed carry no key, so
 * they don't count. Fails open (returns false) on a read error, so a
 * Firestore hiccup never costs a genuine new teacher their trial.
 */
async function schoolAlreadyTrialled(key, uid) {
  if (!key || !STARTER_ONE_PER_SCHOOL) return false;
  try {
    const snap = await getFirestore().collection("users")
      .where("teacherTrialSchoolKey", "==", key)
      .limit(2)
      .get();
    return snap.docs.some((d) => d.id !== uid);
  } catch (err) {
    console.error("[teacherTrialOnUserCreated] school check failed:", err);
    return false;
  }
}

async function teacherTrialOnUserCreatedHandler(event) {
  const snap = event.data;
  if (!snap) return;
  const user = snap.data();
  if (!user) return;

  try {
    const grant = resolveTeacherTrialGrant(user);
    if (!grant) return;

    // Only while STARTER_ONE_PER_SCHOOL is on: a second teacher account naming
    // the same school starts on Free with no offer.
    const key = schoolTrialKey(user.school);
    if (await schoolAlreadyTrialled(key, snap.id)) {
      console.log("[teacherTrialOnUserCreated] no offer: school already had a trial", {uid: snap.id});
      return;
    }

    // An offer, not a grant: no teacherPlan, no dates. The school key is
    // stamped (and re-checked) when the teacher actually starts the trial.
    await snap.ref.set({
      teacherTrialOffer: {
        status: TEACHER_TRIAL_OFFER_STATUS.AVAILABLE,
        offeredAt: FieldValue.serverTimestamp(),
        source: EXISTING_TEACHER_OFFER_SOURCE,
      },
    }, {merge: true});
  } catch (err) {
    console.error("[teacherTrialOnUserCreated] failed:", err);
  }
}

module.exports = {teacherTrialOnUserCreatedHandler, schoolAlreadyTrialled};
