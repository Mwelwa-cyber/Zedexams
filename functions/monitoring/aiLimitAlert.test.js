/** Run: node functions/monitoring/aiLimitAlert.test.js */
const assert = require("node:assert/strict");
const Module = require("node:module");
const {readFileSync} = require("node:fs");
const path = require("node:path");

// aiCostTracking is loaded for its month key only; nothing here reaches Firestore.
const load = Module._load;
Module._load = (id, ...rest) => id === "firebase-admin/firestore" ?
  {getFirestore: () => { throw new Error("no database here"); }, FieldValue: {}, Timestamp: {}} :
  load(id, ...rest);
const {checkAiLimit} = require("./aiLimitAlert");

const NOW = Date.UTC(2026, 11, 31, 6);
const status = (monthCostUsd, budgetUsd) => ({
  enabled: true, monthKey: "2026-12", mode: "admin", monthCostUsd, budgetUsd,
  ratio: monthCostUsd / budgetUsd,
  overBudget: monthCostUsd >= budgetUsd,
  warning: monthCostUsd / budgetUsd >= 0.8 && monthCostUsd < budgetUsd,
});

const docs = {};
const db = {collection: (c) => ({doc: (id) => ({
  get: async () => ({exists: `${c}/${id}` in docs, data: () => docs[`${c}/${id}`]}),
  set: async (v, o) => {
    assert.deepEqual(o, {merge: true});
    docs[`${c}/${id}`] = {...docs[`${c}/${id}`], ...v};
  },
})})};
const mails = [];
const bells = [];
let mailWorks = true;
const run = (now, more = {}) => checkAiLimit({
  db, now: NOW, getBudgetStatus: async () => now,
  sendOpsAlert: async (a) => {
    if (mailWorks) mails.push(a);
    return {delivered: mailWorks};
  },
  notifyAdmins: async (kind, d) => bells.push([kind, d]),
  ...more,
});
const state = () => docs["aiLimitAlerts/2026-12"];

(async () => {
  // Far from the limit: nothing sent, nothing written.
  assert.equal(await run(status(5, 25)), null);
  assert.equal(state(), undefined);

  // The mail did not go: the page says it at once, and the next run mails.
  mailWorks = false;
  assert.equal(await run(status(20, 25)), null);
  assert.equal(state().level, "close");
  assert.equal(state().closeToldUsd, undefined);
  mailWorks = true;
  assert.equal(await run(status(20.5, 25)), "close");
  assert.equal(await run(status(21, 25)), null, "once");
  assert.equal(mails.length, 1);
  assert.match(mails[0].title, /82%/);
  assert.equal(mails[0].inApp, false, "the bell has its own copy, which opens AI costs");
  assert.equal(bells[0][0], "ai_limit");
  assert.equal(bells[0][1].dedupeKey, bells[1][1].dedupeKey, "tried twice, one item in the bell");

  // Reached.
  assert.equal(await run(status(25, 25)), "reached");
  assert.equal(await run(status(25, 25)), null);
  assert.equal(state().level, "reached");
  assert.equal(mails.length, 2);

  // The limit is raised: the notice goes without any mail, and may come back.
  assert.equal(await run(status(25, 35), {tell: false}), null);
  assert.equal(state().level, null);
  assert.equal(await run(status(29, 35), {tell: false}), null, "no mail from a caller that cannot send one");
  assert.equal(state().level, "close");
  assert.equal(await run(status(29, 35)), "close");
  assert.equal(mails.length, 3);

  // A bell that fails does not stop the mail.
  assert.equal(await run(status(35, 35), {notifyAdmins: async () => { throw new Error("x"); }}), "reached");
  assert.equal(mails.length, 4);

  // The five-minute watch runs it, apart from its other work.
  const jobs = readFileSync(path.join(__dirname, "../scheduledOpsHandlers.js"), "utf8");
  assert.match(jobs, /functionErrorWatch: async[\s\S]*checkAiLimit\(\)\s*\.catch\([\s\S]*runFunctionErrorWatch\(\)/);

  console.log("aiLimitAlert: ok");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
