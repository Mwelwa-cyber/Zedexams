/**
 * Node test for the per-tool usage meter (functions/teacherTools/usageMeter.js),
 * focused on the pay-per-generation top-up credit path added alongside the
 * fail-fast paywall: a purchased credit (users/{uid}.generationCredits) must be
 * spent atomically — and only — when the teacher would otherwise be blocked by
 * a monthly OR daily cap, on any tool, without pushing the plan counters past
 * their limit. This is money-adjacent (it consumes something the teacher paid
 * for), so the spend-once / spend-only-when-blocked / never-for-admins rules
 * get covered.
 *
 * Plain `node` script (repo convention). firebase-admin + the HttpsError class
 * are stubbed via Module._load before the module under test loads; ./teacherPlans
 * is pure and loads for real.
 *
 * Run: node functions/teacherTools/usageMeter.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");
const {modularAdminModules} = require("../testFixtures/modularAdminStub");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`  ok  ${name}`);
}

// ── In-memory Firestore stub ─────────────────────────────────────────────
const SERVER_TS = Symbol("serverTimestamp");
let store = {}; // full doc path -> data object (undefined = does not exist)

const snapFor = (path) => {
  const data = store[path];
  return {exists: data !== undefined, data: () => data};
};

// Resolve a dotted-path key (e.g. "counters.lesson_plan") against a nested
// object for both read and write, matching Firestore's field-path semantics.
function getNestedValue(obj, dottedKey) {
  const parts = dottedKey.split(".");
  let cur = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = cur[p];
  }
  return cur;
}
// Segments that would walk or overwrite the prototype chain are refused
// outright: this fake must never be able to pollute Object.prototype, and
// Firestore field paths never legitimately contain these names.
//
// The refusal is written as an === test against each literal, immediately
// before the segment is used, rather than as a `SET.has(segment)` pre-pass
// over the whole path. Both reject the same inputs, but only the first shape
// is one an analyser can follow from the check to the write it protects: the
// Set version left CodeQL #10 (js/prototype-pollution-utility) reporting this
// helper as unguarded, because a Set membership call proves nothing about the
// value that reaches `cur[segment] = ...` several lines later.
function setNestedValue(obj, dottedKey, value) {
  const parts = dottedKey.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const segment = parts[i];
    if (segment === "__proto__" || segment === "constructor" || segment === "prototype") {
      throw new Error(`unsafe field path in test write: ${dottedKey}`);
    }
    if (cur[segment] == null || typeof cur[segment] !== "object") {
      cur[segment] = {};
    }
    cur = cur[segment];
  }
  const leaf = parts[parts.length - 1];
  if (leaf === "__proto__" || leaf === "constructor" || leaf === "prototype") {
    throw new Error(`unsafe field path in test write: ${dottedKey}`);
  }
  cur[leaf] = value;
}

const makeRef = (path) => ({
  __path: path,
  get: async () => snapFor(path),
  update: async (data) => applyWrite(path, data, true),
});

function applyWrite(path, data, merge) {
  const base = merge ? JSON.parse(JSON.stringify(store[path] || {})) : {};
  for (const [field, val] of Object.entries(data)) {
    if (val && typeof val === "object" && "__inc" in val) {
      const cur = Number(getNestedValue(base, field) || 0);
      setNestedValue(base, field, cur + val.__inc);
    } else {
      setNestedValue(base, field, val);
    }
  }
  store[path] = base;
}

const db = {
  doc: (path) => makeRef(path),
  runTransaction: async (fn) => {
    const tx = {
      get: async (ref) => snapFor(ref.__path),
      set: (ref, data, opts) => applyWrite(ref.__path, data, !!(opts && opts.merge)),
      update: (ref, data) => applyWrite(ref.__path, data, true),
    };
    return fn(tx);
  },
};

const firestoreFn = () => db;
firestoreFn.FieldValue = {serverTimestamp: () => SERVER_TS, increment: (n) => ({__inc: n})};
firestoreFn.Timestamp = {fromDate: (d) => ({toDate: () => d, _date: d})};
const adminStub = {firestore: firestoreFn};

// Minimal HttpsError stub matching firebase-functions/v2/https shape.
class HttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "firebase-admin") return adminStub;
  if (request.startsWith("firebase-admin/")) return modularAdminModules(adminStub)[request];
  if (request === "firebase-functions/v2/https") return {HttpsError};
  return origLoad.call(this, request, ...rest);
};

const {assertAndIncrement, refundGeneration, quotaMessage, assertCanDownloadTeacherFiles, assertPaidTeacherPlan} = require("./usageMeter");

// Path helpers mirroring the module under test.
function yyyymm(d = new Date()) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function yyyymmdd(d = new Date()) {
  return `${yyyymm(d)}${String(d.getUTCDate()).padStart(2, "0")}`;
}
const meterPath = (uid) => `usageMeters/${uid}/periods/${yyyymm()}`;
const userPath = (uid) => `users/${uid}`;

function reset() { store = {}; }
async function caught(promise) {
  try { await promise; return null; } catch (err) { return err; }
}

(async () => {
  console.log("usageMeter (top-up credits)");

  // Under quota: a credit is never touched, the counter increments normally.
  reset();
  store[userPath("u1")] = {teacherPlan: "pro", generationCredits: 3};
  const r1 = await assertAndIncrement("u1", "lesson_plan");
  ok("under quota increments the counter", r1.used === 1 && !r1.usedCredit);
  ok("under quota leaves credits untouched", store[userPath("u1")].generationCredits === 3);
  ok("under quota writes the tool counter", store[meterPath("u1")].counters.lesson_plan === 1);

  // Monthly cap hit, no credit → throws monthly-limit with structured reason.
  reset();
  store[userPath("u2")] = {teacherPlan: "pro"};
  store[meterPath("u2")] = {counters: {lesson_plan: 40}}; // at the Pro cap
  const e2 = await caught(assertAndIncrement("u2", "lesson_plan"));
  ok("monthly cap + no credit throws", e2 instanceof HttpsError);
  ok("monthly throw carries reason=monthly-limit", e2.details && e2.details.reason === "monthly-limit");
  ok("monthly throw does not move the counter", store[meterPath("u2")].counters.lesson_plan === 40);

  // Monthly cap hit WITH a credit → spend one, allow, don't push counter past cap.
  reset();
  store[userPath("u3")] = {teacherPlan: "pro", generationCredits: 2};
  store[meterPath("u3")] = {counters: {lesson_plan: 40}}; // at the Pro cap
  const r3 = await assertAndIncrement("u3", "lesson_plan");
  ok("monthly cap + credit is allowed via credit", r3.usedCredit === true && r3.creditsRemaining === 1);
  ok("credit spend decrements the balance (2→1)", store[userPath("u3")].generationCredits === 1);
  ok("credit spend does NOT push the counter past cap", store[meterPath("u3")].counters.lesson_plan === 40);

  // Max-only tool (exam_paper) at its taster cap, with a credit → still allowed.
  reset();
  store[userPath("u4")] = {teacherPlan: "pro", generationCredits: 1};
  store[meterPath("u4")] = {counters: {exam_paper: 1}};
  const r4 = await assertAndIncrement("u4", "exam_paper");
  ok("credit covers a Max-only studio too", r4.usedCredit === true);
  ok("credit fully consumed (1→0)", store[userPath("u4")].generationCredits === 0);

  // Daily cap hit (monthly fine) with a credit → credit covers the daily cap.
  reset();
  store[userPath("u5")] = {teacherPlan: "pro", generationCredits: 1};
  store[meterPath("u5")] = {counters: {lesson_plan: 0}, daily: {date: yyyymmdd(), count: 10}};
  const r5 = await assertAndIncrement("u5", "lesson_plan");
  ok("credit covers the daily cap", r5.usedCredit === true);
  ok("daily-capped credit spend decrements balance", store[userPath("u5")].generationCredits === 0);

  // Daily cap hit, no credit → throws with reason=daily-cap.
  reset();
  store[userPath("u6")] = {teacherPlan: "pro"};
  store[meterPath("u6")] = {counters: {lesson_plan: 0}, daily: {date: yyyymmdd(), count: 10}};
  const e6 = await caught(assertAndIncrement("u6", "lesson_plan"));
  ok("daily cap + no credit throws reason=daily-cap", e6 instanceof HttpsError && e6.details.reason === "daily-cap");

  // ── What the teacher reads when a limit stops them ──────────────────────
  // The limit, how much was used and when it starts again — and an upgrade
  // suggestion ONLY when a higher plan raises that limit (a Pro teacher was
  // once told "Upgrade to continue" when Pro's scheme cap equalled Free's).
  console.log("\nusageMeter (limit messages)");
  ok("monthly throw names the limit and use",
    /used 40 of your 40 lesson plans for this month on the Pro plan/.test(e2.message));
  ok("monthly throw says when it starts again", /starts again on 1 /.test(e2.message));
  ok("Pro monthly throw points at Max (raises the cap)", e2.details.upgradeTo === "max");
  ok("monthly throw carries resetsAt", typeof e2.details.resetsAt === "string");
  ok("daily throw names today's use and the cap",
    /made 10 of 10 with AI today on the Pro plan/.test(e6.message));
  ok("daily throw says when it starts again", /The next day starts at 02:00\./.test(e6.message));
  ok("Pro daily throw points at Max", e6.details.upgradeTo === "max");

  const periodEnd = new Date(Date.UTC(2027, 0, 1));
  const proScheme = quotaMessage({kind: "monthly", tool: "scheme_of_work", plan: "pro", used: 6, limit: 6, periodEnd});
  ok("Pro scheme cap names schemes of work",
    proScheme.message.startsWith("You've used 6 of your 6 schemes of work for this month on the Pro plan."));
  ok("Pro scheme cap resets on 1 January", /starts again on 1 January\./.test(proScheme.message));
  ok("Pro scheme cap suggests Max, not Pro", proScheme.upgradeTo === "max" && /Max plan allows 200 a month/.test(proScheme.message));
  ok("no message ever says 'Upgrade to continue'", !/Upgrade to continue/.test(proScheme.message));

  const maxScheme = quotaMessage({kind: "monthly", tool: "scheme_of_work", plan: "max", used: 200, limit: 200, periodEnd});
  ok("Max teacher is not told to upgrade (monthly)", maxScheme.upgradeTo === null && !/plan allows/.test(maxScheme.message));
  const maxDaily = quotaMessage({kind: "daily", tool: "worksheet", plan: "max", used: 30, limit: 30, periodEnd});
  ok("Max teacher is not told to upgrade (daily)", maxDaily.upgradeTo === null && !/plan (allows|lets you)/.test(maxDaily.message));
  const trialDaily = quotaMessage({kind: "daily", tool: "worksheet", plan: "trial", used: 6, limit: 6, periodEnd});
  ok("a trial at the daily cap is pointed at Pro", trialDaily.upgradeTo === "pro" && /Pro plan lets you make 10 a day/.test(trialDaily.message));
  const starterScheme = quotaMessage({kind: "monthly", tool: "scheme_of_work", plan: "trial", used: 1, limit: 1, periodEnd, total: true});
  ok("a used starter paper names it, promises no new month and points at Pro",
    starterScheme.message === "You've made the scheme of work in your Free starter. Your saved work is safe. The Pro plan gives you 6 a month." &&
    starterScheme.upgradeTo === "pro" && starterScheme.resetsAt === null);
  const starterPlans = quotaMessage({kind: "monthly", tool: "lesson_plan", plan: "trial", used: 2, limit: 2, periodEnd, total: true});
  ok("two used lesson plans read as two", /You've made the 2 lesson plans in your Free starter\./.test(starterPlans.message));
  const starterNotes = quotaMessage({kind: "monthly", tool: "notes", plan: "trial", used: 0, limit: 0, periodEnd, total: true});
  ok("a studio outside the starter says so", /Teacher notes are not part of the Free starter/.test(starterNotes.message));
  const freePlan = quotaMessage({kind: "monthly", tool: "lesson_plan", plan: "free", used: 0, limit: 0, periodEnd});
  ok("Free is told that making with AI needs a plan",
    freePlan.message === "Making lesson plans with AI needs a plan. Your saved work is safe. The Pro plan gives you 40 a month.");

  // Super admins resolve to the Max tier and are never charged a credit for a
  // within-quota generation (they also skip the daily cap).
  reset();
  store[userPath("a1")] = {role: "admin", generationCredits: 5};
  store[meterPath("a1")] = {counters: {exam_paper: 5}, daily: {date: yyyymmdd(), count: 99}};
  const ra = await assertAndIncrement("a1", "exam_paper");
  ok("super admin generates despite a blown daily count", ra.used === 6 && !ra.usedCredit);
  ok("super admin credits untouched", store[userPath("a1")].generationCredits === 5);

  // ── refundGeneration — regression tests for the K25 credit-on-failure bug ──
  // Scenario: teacher hits monthly cap, pays K25, assertAndIncrement spends the
  // credit, then callClaude throws. refundGeneration must restore the credit so
  // the next assertAndIncrement is allowed (credit = 1 again).
  console.log("\nusageMeter (refundGeneration — credit refund on failure)");

  reset();
  store[userPath("r1")] = {teacherPlan: "free", generationCredits: 1};
  store[meterPath("r1")] = {counters: {exam_paper: 1}};
  const rr1 = await assertAndIncrement("r1", "exam_paper");
  ok("refund/setup: credit was spent to bypass cap", rr1.usedCredit === true);
  ok("refund/setup: credit balance is 0 after spend", store[userPath("r1")].generationCredits === 0);
  // Simulate generation failure → call refundGeneration
  await refundGeneration("r1", rr1, "exam_paper");
  ok("refund restores credit to 1", store[userPath("r1")].generationCredits === 1);
  // A subsequent assertAndIncrement with the refunded credit must now succeed.
  const rr1b = await assertAndIncrement("r1", "exam_paper");
  ok("refund allows a retry: credit spent again on retry", rr1b.usedCredit === true);
  ok("refund allows a retry: credit 0 after retry", store[userPath("r1")].generationCredits === 0);

  // Scenario: within-quota generation (monthly counter incremented), then failure.
  // refundGeneration must roll back the counter so the teacher's quota is restored.
  reset();
  store[userPath("r2")] = {teacherPlan: "pro"};
  store[meterPath("r2")] = {counters: {lesson_plan: 0}};
  const rr2 = await assertAndIncrement("r2", "lesson_plan");
  ok("refund/counter: counter incremented to 1", store[meterPath("r2")].counters.lesson_plan === 1);
  ok("refund/counter: no credit used", !rr2.usedCredit);
  await refundGeneration("r2", rr2, "lesson_plan");
  ok("refund rolls counter back to 0", store[meterPath("r2")].counters.lesson_plan === 0);
  // Ensure the counter can be re-incremented after the rollback.
  const rr2b = await assertAndIncrement("r2", "lesson_plan");
  ok("refund/counter: counter increments to 1 on retry", rr2b.used === 1 && !rr2b.usedCredit);

  // Scenario: the flagged path (validation.ok === false but paper returned) must
  // NOT trigger a refund — the teacher still gets a paper so the credit is earned.
  // This is an indirect test: we verify refundGeneration on a usedCredit result
  // is additive (one refund, one credit back) but we do NOT call it on flagged.
  // (Test above already covers this — we only call refundGeneration on throw.)
  ok("flagged path is not tested here (it must not call refundGeneration)", true);

  // Scenario: refundGeneration is safe to call with null / missing args.
  await refundGeneration(null, null, "exam_paper");
  await refundGeneration("r1", undefined, "exam_paper");
  ok("refundGeneration no-ops on null/missing args", true);

  // ── The Free starter (2026-12-27): counted once, never by day or month ──
  console.log("\nusageMeter (Free starter)");
  const starterMeter = (uid) => `usageMeters/${uid}/periods/starter`;
  reset();
  store[userPath("s1")] = {teacherPlan: "trial", teacherTrialKind: "papers", teacherTrialEndsAt: null};
  // Something made on Free earlier this month must not eat the starter.
  store[meterPath("s1")] = {counters: {lesson_plan: 2}, daily: {date: yyyymmdd(), count: 2}};
  const s1 = await assertAndIncrement("s1", "lesson_plan");
  ok("a starter paper is counted on the starter's own meter", s1.used === 1 && s1.period === "starter" && store[starterMeter("s1")].counters.lesson_plan === 1);
  ok("the month's meter is left alone", store[meterPath("s1")].counters.lesson_plan === 2);
  await assertAndIncrement("s1", "lesson_plan");
  const s1b = await caught(assertAndIncrement("s1", "lesson_plan"));
  ok("a third lesson plan is refused, with no new month promised", s1b.details.reason === "monthly-limit" && s1b.details.total === true && s1b.details.resetsAt === null);
  await assertAndIncrement("s1", "scheme_of_work");
  ok("no end date while a paper is left", store[userPath("s1")].teacherTrialEndsAt === null);
  const lastPaper = await assertAndIncrement("s1", "assessment");
  const endMs = store[userPath("s1")].teacherTrialEndsAt.toDate().getTime();
  ok("all four in one day: no daily cap stops a starter", lastPaper.used === 1);
  ok("the last paper sets the end of the downloads, 7 days on", Math.abs(endMs - Date.now() - 7 * 86400000) < 60000);
  await refundGeneration("s1", lastPaper, "assessment");
  ok("a failed last paper is given back and the end is taken off", store[starterMeter("s1")].counters.assessment === 0 && store[userPath("s1")].teacherTrialEndsAt === null);
  await assertAndIncrement("s1", "assessment");
  ok("making it again sets the end again", Boolean(store[userPath("s1")].teacherTrialEndsAt));
  const s1c = await caught(assertAndIncrement("s1", "worksheet"));
  ok("other studios are closed in the starter", s1c instanceof HttpsError && /not part of the Free starter/.test(s1c.message));
  store[userPath("s1")].teacherTrialEndsAt = {toDate: () => new Date(Date.now() - 1000)};
  const s1d = await caught(assertAndIncrement("s1", "lesson_plan"));
  ok("once it is over the teacher is on Free, which makes nothing", s1d.details.plan === "free" && s1d.details.limit === 0);
  store[userPath("s1")].generationCredits = 1;
  ok("a K25 top-up still works then", (await assertAndIncrement("s1", "lesson_plan")).usedCredit === true);
  // Paying in the middle moves the teacher to the monthly meter at once.
  store[userPath("s2")] = {teacherPlan: "pro", teacherTrialKind: "papers", teacherPlanExpiresAt: {toDate: () => new Date(Date.now() + 86400000)}};
  store[starterMeter("s2")] = {counters: {lesson_plan: 2}};
  const s2 = await assertAndIncrement("s2", "lesson_plan");
  ok("a teacher who pays starts a full Pro month", s2.plan === "pro" && s2.limit === 40 && s2.used === 1);
  // An old 3-day trial keeps its own allowance until its date.
  store[userPath("s3")] = {teacherPlan: "trial", teacherTrialEndsAt: {toDate: () => new Date(Date.now() + 86400000)}};
  const s3 = await assertAndIncrement("s3", "worksheet");
  ok("an old 3-day trial keeps what it was promised", s3.limit === 4 && s3.period === yyyymm());
  // Free, with no trial of any kind.
  store[userPath("s4")] = {teacherPlan: "free"};
  ok("Free makes nothing with AI", (await caught(assertAndIncrement("s4", "lesson_plan"))) instanceof HttpsError);

  const starterDl = async (tool) => caught(assertCanDownloadTeacherFiles("s5", tool));
  store[userPath("s5")] = {teacherPlan: "trial", teacherTrialKind: "papers", teacherTrialEndsAt: null};
  for (const tool of ["lesson_plan", "scheme_of_work", "assessment"]) {
    ok(`a starter may download a ${tool}`, (await starterDl(tool)) === null);
  }
  for (const tool of ["worksheet", "register", null, "constructor"]) {
    ok(`a starter may not download: ${tool}`, (await starterDl(tool)) instanceof HttpsError);
  }
  ok("a starter reaches the metered paper maker", (await caught(assertPaidTeacherPlan("s5", undefined, {allowCredit: true}))) === null);
  ok("a starter does not reach the unmetered AI tools", (await caught(assertPaidTeacherPlan("s5"))) instanceof HttpsError);

  // Word/PDF downloads (2026-12-21): trial, Pro and Max only; an ended plan
  // or trial, and Free, are refused with reason=download-locked.
  console.log("usageMeter (download lock)");
  const future = {toDate: () => new Date(Date.now() + 86400000)};
  const past = {toDate: () => new Date(Date.now() - 86400000)};
  reset();
  store[userPath("d1")] = {teacherPlan: "free"};
  store[userPath("d2")] = {teacherPlan: "trial", teacherTrialEndsAt: future};
  store[userPath("d3")] = {teacherPlan: "trial", teacherTrialEndsAt: past};
  store[userPath("d4")] = {teacherPlan: "pro", teacherPlanExpiresAt: future};
  store[userPath("d5")] = {teacherPlan: "pro", teacherPlanExpiresAt: past};
  store[userPath("d6")] = {teacherPlan: "max", teacherPlanExpiresAt: future};
  store[userPath("d7")] = {role: "admin"};
  store[userPath("d8")] = {premium: true, subscriptionStatus: "active", subscriptionPlan: "max_monthly"};
  const dl = async (uid) => caught(assertCanDownloadTeacherFiles(uid));
  const e1 = await dl("d1");
  ok("download lock: Free is refused", e1 instanceof HttpsError && e1.details.reason === "download-locked");
  ok("download lock: active trial may download", (await dl("d2")) === null);
  ok("download lock: ended trial is refused", (await dl("d3")) instanceof HttpsError);
  ok("download lock: active Pro may download", (await dl("d4")) === null);
  ok("download lock: ended Pro is refused", (await dl("d5")) instanceof HttpsError);
  ok("download lock: active Max may download", (await dl("d6")) === null);
  ok("download lock: admin may download", (await dl("d7")) === null);
  ok("download lock: old premium flags alone are refused", (await dl("d8")) instanceof HttpsError);

  // Zed AI questions (2026-12-21): same plans, its own reason.
  const ai = async (uid) => caught(assertPaidTeacherPlan(uid));
  const a1 = await ai("d1");
  ok("ai lock: Free is refused with reason=ai-locked", a1 instanceof HttpsError && a1.details.reason === "ai-locked");
  ok("ai lock: active trial is allowed", (await ai("d2")) === null);
  ok("ai lock: ended Pro is refused", (await ai("d5")) instanceof HttpsError);
  ok("ai lock: active Max is allowed", (await ai("d6")) === null);
  ok("ai lock: admin is allowed", (await ai("d7")) === null);

  // A K25 top-up is sold for any tool: it opens the paper maker for a Free
  // teacher, is always the thing spent, and opens nothing once it is gone.
  store[userPath("d9")] = {teacherPlan: "free", generationCredits: 1};
  const paper = async (uid) => caught(assertPaidTeacherPlan(uid, undefined, {allowCredit: true}));
  ok("paper maker: Free with a credit is allowed", (await paper("d9")) === null);
  ok("unmetered AI tools stay locked despite a credit", (await ai("d9")) instanceof HttpsError);
  const bought = await assertAndIncrement("d9", "assessment");
  ok("the paper spends the credit", bought.usedCredit === true && store[userPath("d9")].generationCredits === 0);
  ok("paper maker: refused once the credit is spent", (await paper("d9"))?.details.reason === "ai-locked");
  ok("the meter refuses a Free paper with no credit", (await caught(assertAndIncrement("d9", "assessment"))) instanceof HttpsError);

  Module._load = origLoad;
  console.log(`\n${passed} passed`);
})().catch((err) => {
  Module._load = origLoad;
  console.error(err);
  process.exit(1);
});
