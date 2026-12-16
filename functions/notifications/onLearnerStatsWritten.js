/**
 * Streak-milestone notifications, and the practice day the reminders use.
 *
 * Also stamps users/{uid}.lastAttemptDate on each new learning day, which is
 * what the learner reminder crons query (practiceDayCore.js).
 *
 * Watches learnerStats/{uid} (where gamificationService writes currentStreak)
 * and fires a celebratory notification when a learner's streak crosses 7, 30 or
 * 100 days. Server-authored via a Firestore trigger so the milestone can't be
 * forged by a tampered client (which can write its own learnerStats but cannot
 * write into notifications/{uid}/feed — create is server-only).
 *
 * Pinned to africa-south1 to share a region with the (default) Firestore
 * database, matching the other onDocument* triggers.
 */

const {onDocumentWritten} = require("firebase-functions/v2/firestore");
const {createNotification} = require("./createNotification");
const {recordedNewLearningDay, practiceDayPatch} = require("./practiceDayCore");
const {lusakaDayString} = require("../lusakaTime");

const COMMON_OPTS = {
  region: "africa-south1",
  timeoutSeconds: 60,
  memory: "256MiB",
};

const MILESTONES = [7, 30, 100];

const onLearnerStatsWritten = onDocumentWritten(
    {document: "learnerStats/{uid}", ...COMMON_OPTS},
    async (event) => {
      const uid = event.params.uid;
      const before = event.data && event.data.before && event.data.before.exists ?
        event.data.before.data() : null;
      const after = event.data && event.data.after && event.data.after.exists ?
        event.data.after.data() : null;
      if (!after) return;

      // A new learning day: stamp users/{uid}.lastAttemptDate so the learner
      // reminder jobs find this learner (see practiceDayCore.js). Its own
      // try/catch, so a failure here never blocks the milestone below.
      if (recordedNewLearningDay(before, after)) {
        try {
          const {getFirestore} = require("firebase-admin/firestore");
          const userRef = getFirestore().collection("users").doc(uid);
          const userSnap = await userRef.get();
          const patch = practiceDayPatch(
              userSnap.exists ? userSnap.data() : null,
              lusakaDayString(new Date()),
          );
          if (patch) await userRef.update(patch);
        } catch (err) {
          console.warn(
              `[practiceDay] stamping lastAttemptDate for ${uid} failed`,
              (err && err.message) || err,
          );
        }
      }

      const prevStreak = Number((before && before.currentStreak) || 0);
      const curStreak = Number(after.currentStreak || 0);
      // Only react to an increase, and only when it crosses a milestone.
      if (curStreak <= prevStreak) return;
      const milestone = MILESTONES.find((m) => curStreak >= m && prevStreak < m);
      if (!milestone) return;

      try {
        await createNotification({
          uid,
          category: "learning",
          type: "streak_milestone",
          title: `${milestone}-day streak! 🔥`,
          body: `You've practised ${milestone} days in a row. Amazing work — keep it going!`,
          priority: "medium",
          icon: "academic-cap",
          action: {label: "View your streak", url: "/dashboard"},
          // One notification per milestone per day window — guards retries.
          dedupeKey: `streak-${milestone}`,
          source: "streak-milestone",
        });
      } catch (err) {
        console.warn(
            `[notifications] streak milestone for ${uid} failed`,
            (err && err.message) || err,
        );
      }
    },
);

module.exports = {onLearnerStatsWritten, MILESTONES};
