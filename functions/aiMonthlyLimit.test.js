"use strict";

/**
 * The monthly AI limit an admin types: setAiMonthlyLimit, and what the gate
 * (aiCostTracking) and the admin page make of it. Runs the real modules against
 * a stand-in database. Plain node script.
 *
 * Run: node functions/aiMonthlyLimit.test.js
 */

const assert = require("node:assert/strict");
const Module = require("node:module");

let store; // "settings/aiMonthlyLimit" -> data
let spentUsd;
let readFails;
let admin;

const docAt = (path) => ({
  path,
  collection: (name) => colAt(`${path}/${name}`),
  set: async (data) => {
    store[path] = {...store[path], ...data};
  },
  get: async () => {
    if (readFails && path.startsWith("settings/")) throw new Error("unavailable");
    if (path.startsWith("aiUsageMonthly/")) return {exists: true, data: () => ({totalCostUsd: spentUsd})};
    return {exists: path in store, data: () => store[path]};
  },
});
const nothing = {docs: [], forEach: () => {}};
const colAt = (path) => ({
  doc: (id) => docAt(`${path}/${id}`),
  add: async (row) => {
    store.audits.push(row);
    return {id: "log"};
  },
  where: () => colAt(path),
  aggregate: () => ({get: async () => ({data: () => ({count: 0, reservedUsd: 0, actualUsd: 0})})}),
  get: async () => nothing, // nobody paid anything: the automatic limit is the floor
});
const db = {
  collection: colAt,
  runTransaction: (fn) => fn({
    get: (ref) => ref.get(),
    set: (ref, data) => {
      store[ref.path] = data;
    },
  }),
};
class HttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const SET_AT = {toMillis: () => 1767168000000};
const stubs = {
  "firebase-functions/v2/https": {HttpsError, onCall: (_opts, run) => run},
  "firebase-admin/firestore": {
    getFirestore: () => db,
    FieldValue: {serverTimestamp: () => SET_AT},
    Timestamp: {fromDate: (d) => d},
    AggregateField: {count: () => 0, sum: () => 0},
  },
  "./security/requireAdminMfa": {requireAdminMfa: async () => {
    if (!admin) throw new HttpsError("permission-denied", "Administrator access required.");
    return {uid: "boss", email: "boss@example.com"};
  }},
  "./opsAlert": {sendOpsAlert: async () => {}},
};
const load = Module._load;
Module._load = (id, ...rest) => stubs[id] || load(id, ...rest);

// Production's own settings.
Object.assign(process.env, {
  AI_BUDGET_MODE: "revenue_linked", AI_BUDGET_FLOOR_USD: "25", AI_MONTHLY_BUDGET_USD: "100",
});
const {setAiMonthlyLimit} = require("./aiMonthlyLimit");
const {getAiBudgetEnforcement} = require("./aiBudgetEnforcement");
const {checkAiLimit} = require("./monitoring/aiLimitAlert");
const {getBudgetStatus, forgetAdminLimit, _resetBudgetCache} = require("./aiCostTracking");

const DOC = "settings/aiMonthlyLimit";
const save = (limitUsd, typedAgainUsd) => setAiMonthlyLimit({data: {limitUsd, typedAgainUsd}});
const limitNow = async () => (await getBudgetStatus()).budgetUsd;
function fresh() {
  store = {audits: []};
  spentUsd = 23.61;
  readFails = false;
  admin = true;
  _resetBudgetCache();
}

(async () => {
  // Until a number is saved nothing changes: today's automatic $25.
  fresh();
  let status = await getBudgetStatus();
  assert.equal(status.budgetUsd, 25);
  assert.equal(status.mode, "revenue_linked");

  // A typed limit is the limit, at once for the instance that saved it, and a
  // higher one takes "nearly used" off the admin pages.
  const notice = `aiLimitAlerts/${new Date().toISOString().slice(0, 7)}`;
  store[notice] = {level: "close", closeToldUsd: 25};
  assert.deepEqual(await save(35), {changed: true, limitUsd: 35});
  assert.equal(store[notice].level, null);
  assert.equal(store[notice].closeToldUsd, 25, "what was told already is kept");
  status = await getBudgetStatus();
  assert.equal(status.budgetUsd, 35);
  assert.equal(status.mode, "admin");
  assert.equal(status.overBudget, false);
  spentUsd = 35;
  _resetBudgetCache();
  assert.equal((await getBudgetStatus()).overBudget, true, "and it stops the AI");

  // The warning goes by the typed number too, not by the automatic $25.
  const mails = [];
  const watch = async (usd) => {
    spentUsd = usd;
    _resetBudgetCache();
    return checkAiLimit({
      notifyAdmins: async () => {},
      sendOpsAlert: async (mail) => {
        mails.push(mail);
        return {delivered: true};
      },
    });
  };
  assert.equal(await watch(26), null, "over $25, but far from the typed $35");
  assert.equal(await watch(28), "close");
  assert.equal(await watch(35), "reached");
  assert.equal(await watch(35), null, "once");
  assert.match(mails[1].lines.join(" "), /\$35\.00 of \$35\.00.*An admin typed this limit/);

  // Who, from what and to what is in the admin log.
  assert.equal(store.audits.length, 1);
  const [log] = store.audits;
  assert.equal(log.action, "ai.limit_change");
  assert.equal(log.actorUid, "boss");
  assert.deepEqual(log.before, {limitUsd: 25, automatic: true});
  assert.deepEqual(log.after, {limitUsd: 35, automatic: false});

  // The same number again changes nothing and logs nothing.
  assert.equal((await save(35)).changed, false);
  assert.equal(store.audits.length, 1);

  // A slip is refused, and the limit stays what it was.
  for (const bad of [0, 9, -35, 350, 3500, 35.5, NaN, "35", "", undefined, true, {}]) {
    await assert.rejects(save(bad, bad), {code: "invalid-argument"}, `${String(bad)} is refused`);
  }
  assert.equal(await limitNow(), 35);

  // More than twice the limit now needs the same number typed again.
  await assert.rejects(save(71), {code: "failed-precondition"});
  await assert.rejects(save(71, 70), {code: "failed-precondition"});
  assert.equal(await limitNow(), 35);
  assert.equal((await save(70)).changed, true, "twice is not more than twice");
  assert.equal((await save(141, 141)).changed, true);
  assert.equal((await save(20)).changed, true, "lowering never needs it");
  assert.equal(await limitNow(), 20);

  // Back to automatic.
  assert.equal((await save(null)).changed, true);
  assert.equal(await limitNow(), 25);
  assert.deepEqual(store.audits.at(-1).after, {limitUsd: 25, automatic: true});
  assert.equal((await save(null)).changed, false);

  // There is always a limit: with no automatic one there is nothing to go back to.
  await save(30);
  const env = {...process.env};
  for (const key of ["AI_BUDGET_MODE", "AI_BUDGET_FLOOR_USD", "AI_MONTHLY_BUDGET_USD"]) delete process.env[key];
  await assert.rejects(save(null), {code: "failed-precondition"});
  assert.equal(await limitNow(), 30);
  Object.assign(process.env, env);

  // Only an admin.
  admin = false;
  await assert.rejects(save(40), {code: "permission-denied"});
  assert.equal(store[DOC].limitUsd, 30);
  admin = true;

  // A read that fails keeps the last number seen; a cold start then has the automatic one.
  readFails = true;
  forgetAdminLimit();
  assert.equal(await limitNow(), 30);
  _resetBudgetCache();
  assert.equal(await limitNow(), 25);

  // A number nobody could have saved is not a limit.
  for (const odd of [0, 5, 1e9, "35", null]) {
    fresh();
    store[DOC] = {limitUsd: odd};
    assert.equal(await limitNow(), 25, `stored ${odd}`);
  }

  // The admin page reads the change even where the old number was still kept.
  fresh();
  let page = await getAiBudgetEnforcement({});
  assert.equal(page.budget.budgetUsd, 25);
  assert.deepEqual(page.limit, {
    setUsd: null, setAtMs: null, setByEmail: null, automaticUsd: 25, automaticShare: 0.3,
    minUsd: 10, maxUsd: 300, bigJump: 2,
  });
  store[DOC] = {limitUsd: 40, setAt: SET_AT, setBy: "boss", setByEmail: "boss@example.com"};
  page = await getAiBudgetEnforcement({});
  assert.equal(page.budget.budgetUsd, 40);
  assert.equal(page.limit.setUsd, 40);
  assert.equal(page.limit.setByEmail, "boss@example.com");
  assert.equal(page.limit.automaticUsd, 25);
  readFails = true;
  assert.equal((await getAiBudgetEnforcement({})).limit, null, "no box rather than a wrong number");

  console.log("monthly AI limit: ok");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
