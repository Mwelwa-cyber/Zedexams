/**
 * Public marketing stats aggregator (audit C4).
 *
 * The marketing page used to claim "Built in Zambia, CBC-aligned, etc."
 * with no quantitative backing. This cron writes a single doc the
 * marketing surface reads anonymously to render real numbers:
 *
 *   publicStats/global: {
 *     learners:                <number>  // total learner accounts
 *     gamesPlayedThisWeek:     <number>  // scores.playedAt >= 7d ago
 *     quizzesTakenAllTime:     <number>  // results.* total
 *     quizzesAvailable:        <number>  // quizzes where status==published
 *     updatedAt:               serverTimestamp
 *   }
 *
 * Why a cron instead of read-on-render:
 *   - Cheapest path to anonymous visitors. One getDoc on the marketing
 *     page beats running four count queries per visit.
 *   - Several of the underlying collections (users, results) require
 *     auth to read directly — the cron uses admin SDK so it can scan
 *     them once and surface the totals to the public.
 *
 * 30-minute cadence: marketing-page numbers don't need to be real-time;
 * a half-hour staleness is invisible to a visitor and saves Firestore
 * read budget. Anyone needing "live" numbers (admin dashboards) reads
 * the source collections directly.
 */

const {FieldValue, Timestamp, getFirestore} = require("firebase-admin/firestore");
const {onSchedule} = require("firebase-functions/v2/scheduler");

const STATS_OPTS = {
  maxInstances: 1,
  schedule: "every 30 minutes",
  region: "us-central1",
  timeoutSeconds: 120,
  memory: "256MiB",
};

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const updatePublicStats = onSchedule(STATS_OPTS, async () => {
  const db = getFirestore();
  const sevenDaysAgo = Timestamp.fromMillis(Date.now() - SEVEN_DAYS_MS);

  // Run all four counts in parallel — independent reads, fastest wall
  // time for the cron. Aggregate count() is a single read per ~1000
  // matched docs, so even a 10k-row results collection costs <10 reads.
  const queries = {
    learners: db.collection("users").where("role", "==", "learner"),
    gamesPlayedThisWeek: db.collection("scores").where("playedAt", ">=", sevenDaysAgo),
    quizzesTakenAllTime: db.collection("results"),
    quizzesAvailable: db.collection("quizzes").where("status", "==", "published"),
  };
  const names = Object.keys(queries);
  const counts = await Promise.allSettled(names.map((name) => queries[name].count().get()));

  // Only what was really counted is written. A failed count leaves its last
  // good number in place, rather than telling every visitor it is zero.
  const stats = {};
  counts.forEach((result, i) => {
    if (result.status === "fulfilled") stats[names[i]] = result.value.data().count;
    else console.error(`[publicStats] ${names[i]} count failed`, result.reason);
  });
  if (!Object.keys(stats).length) return;

  stats.updatedAt = FieldValue.serverTimestamp();
  await db.collection("publicStats").doc("global").set(stats, {merge: true});
});

module.exports = {updatePublicStats};
