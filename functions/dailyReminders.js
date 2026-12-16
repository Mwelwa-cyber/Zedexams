/**
 * Daily streak-reminder push (Audit A5.2).
 *
 * Cron at 16:00 Africa/Lusaka. Targets learners whose streaks are on the
 * line — i.e. they practised yesterday but haven't yet today — and sends
 * a friendly nudge via FCM. Tokens are collected client-side by A5.1's
 * registerToken helper into users/{uid}.fcmTokens.
 *
 * 16:00 is intentional: late enough that most learners who would have
 * practised already have, early enough that a nudge still leaves time to
 * sit down with the device before bedtime. We can A/B-tune later.
 *
 * NotRegistered tokens (the OS revoked the subscription, or the user
 * uninstalled the PWA) are pruned in-place — keeps fcmTokens tidy without
 * a separate sweep.
 *
 * Observability: writes a summary to agentJobs (department: "growth")
 * matching the existing Quill / Cala pattern, so the /admin/agents
 * dashboard surfaces this cron's stats alongside the others.
 */

const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {getMessaging} = require("firebase-admin/messaging");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {isPrunableToken, pruneDeadTokensByUid} = require("./notifications/sendPushToUser");
const {shouldSendPush} = require("./notifications/notificationPrefsCore");

const REMINDER_OPTS = {
  maxInstances: 1,
  schedule: "every day 16:00",
  timeZone: "Africa/Lusaka",
  region: "us-central1",
  timeoutSeconds: 540, // up to 9 min — generous so a slow batch doesn't truncate
  memory: "512MiB",
};

// users.lastAttemptDate is stamped server-side by onLearnerStatsWritten
// (notifications/practiceDayCore.js) with the Lusaka day, each time a learner
// finishes a quiz, note, game round or the Daily Quiz. This cron fires at
// 16:00 Africa/Lusaka (UTC+2, no DST) which is 14:00 UTC, so the UTC date
// below and the Lusaka date are always the same calendar day at fire time.
function dateKey(offsetDays = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

const dailyStreakReminders = onSchedule(REMINDER_OPTS, async () => {
  const db = getFirestore();
  const messaging = getMessaging();
  const start = Date.now();

  const today = dateKey(0);
  const yesterday = dateKey(-1);

  // Target users who practised yesterday but not today. Single equality
  // query is index-free; we filter in memory for the rest. At 1k learners
  // this is cheap; if the user base hits 100k we'll switch to a
  // collectionGroup index on lastAttemptDate.
  const snap = await db
    .collection("users")
    .where("lastAttemptDate", "==", yesterday)
    .get()
    .catch((err) => {
      console.error("[dailyStreakReminders] query failed", err);
      return null;
    });

  const summary = {
    dateKey: today,
    candidates: 0,
    sent: 0,
    failed: 0,
    pruned: 0,
    errors: [],
  };

  if (!snap || snap.empty) {
    await db.collection("agentJobs").add({
      agentId: "daily-reminder",
      department: "growth",
      status: "done",
      input: {runType: "daily-streak-reminder", dateKey: today},
      output: {reminder: summary},
      createdBy: "system",
      createdAt: FieldValue.serverTimestamp(),
      runMs: Date.now() - start,
    });
    return;
  }

  // Collect (uid, token) pairs across all candidates so we can batch.
  // sendEachForMulticast accepts up to 500 tokens per call.
  const pairs = [];
  const now = new Date();
  for (const docSnap of snap.docs) {
    const data = docSnap.data() || {};
    if (data.lastAttemptDate === today) continue; // raced — already practised
    // Respect the learner's notification preferences: skip push if they've
    // turned off push / the Learning category, or are in quiet hours / muted.
    // (The in-app nudge still lands via dailyPracticeReminders.) Uses the
    // already-read user doc, so no extra read.
    if (!shouldSendPush(data.notificationPrefs, "learning", now)) continue;
    const tokens = Array.isArray(data.fcmTokens) ? data.fcmTokens : [];
    if (tokens.length === 0) continue;
    summary.candidates += 1;
    for (const token of tokens) {
      pairs.push({uid: docSnap.id, token});
    }
  }

  // Per-token bookkeeping — group bad tokens back to their user so we can
  // remove them in a single arrayRemove update.
  const tokensToRemoveByUid = new Map();

  const BATCH = 500;
  for (let i = 0; i < pairs.length; i += BATCH) {
    const slice = pairs.slice(i, i + BATCH);
    const message = {
      tokens: slice.map((p) => p.token),
      notification: {
        title: "Pako misses you 👋",
        body: "Take today's quiz to keep your streak alive!",
      },
      webpush: {
        fcmOptions: {
          // Open the dashboard when the learner taps the notification.
          link: "https://zedexams.com/dashboard",
        },
        notification: {
          icon: "/zedexams-logo.png?v=4",
          badge: "/zedexams-logo.png?v=4",
          // Collapse onto the previous streak nudge instead of stacking a fresh
          // one every day — un-collapsed piles read as spam to Chrome. Matches
          // buildFcmPayload()'s tag scheme for the type "daily_streak".
          tag: "zedexams-daily_streak",
        },
      },
      android: {
        priority: "high",
        collapseKey: "zedexams-daily_streak",
      },
      data: {
        link: "https://zedexams.com/dashboard",
        tag: "zedexams-daily_streak",
      },
    };

    let response;
    try {
      response = await messaging.sendEachForMulticast(message);
    } catch (err) {
      console.error("[dailyStreakReminders] sendEachForMulticast failed", err);
      summary.errors.push(String(err && err.message || err).slice(0, 200));
      summary.failed += slice.length;
      continue;
    }

    summary.sent += response.successCount;
    summary.failed += response.failureCount;

    response.responses.forEach((res, idx) => {
      if (res.success) return;
      const code = res.error && res.error.code;
      // The "user uninstalled / revoked" codes — safe to prune.
      if (isPrunableToken(code)) {
        const {uid, token} = slice[idx];
        if (!tokensToRemoveByUid.has(uid)) tokensToRemoveByUid.set(uid, []);
        tokensToRemoveByUid.get(uid).push(token);
      } else if (res.error) {
        summary.errors.push(
            String(res.error.message || res.error.code || "unknown").slice(0, 200),
        );
      }
    });
  }

  // Prune dead tokens — best-effort; one updateDoc per user via the shared
  // helper. arrayRemove is idempotent so a race with a fresh registerToken on
  // the client can't corrupt anything.
  summary.pruned += await pruneDeadTokensByUid(db, tokensToRemoveByUid);

  // Truncate the errors array so the agentJobs doc stays small.
  summary.errors = summary.errors.slice(0, 20);

  await db.collection("agentJobs").add({
    agentId: "daily-reminder",
    department: "growth",
    status: summary.failed > 0 ? "awaiting_approval" : "done",
    input: {runType: "daily-streak-reminder", dateKey: today},
    output: {reminder: summary},
    createdBy: "system",
    createdAt: FieldValue.serverTimestamp(),
    runMs: Date.now() - start,
  });
});

module.exports = {dailyStreakReminders};
