"use strict";

/** Run: npm run test:play-renewal-stop */

const assert = require("node:assert/strict");
const {stopLeftoverPlayRenewals, WINDOW_MS, PAGE_SIZE} = require("./playRenewalStop");
const {cancelSubscription, fetchSubscriptionV2, PlayConfigError} = require("./googlePlayBilling");

const NOW = Date.parse("2026-12-24T09:00:00Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const web = (over = {}) => ({
  userId: "kid", provider: "lenco", planId: "monthly", status: "successful", confirmedAt: new Date(NOW - HOUR), ...over,
});
const play = (over = {}) => ({
  userId: "kid", provider: "google_play", planId: "monthly", status: "successful",
  confirmedAt: new Date(NOW - 40 * DAY), googlePlayPurchaseToken: "tok", googlePlayProductType: "subs", ...over,
});
const onWeb = {subscriptionProvider: "lenco", subscriptionExpiry: new Date(NOW + 29 * DAY)};

function world({payments, users = {kid: onWeb}, subs = {tok: {state: "SUBSCRIPTION_STATE_ON_HOLD"}}, ...over}) {
  const log = [];
  const docs = () => Object.entries(payments).map(([id, data]) => ({
    id, data: () => data, ref: {update: async (patch) => { payments[id] = {...payments[id], ...patch}; }},
  }));
  const query = (rows) => ({
    where: (f, op, v) => query(rows.filter((d) => op === "==" ? d.data()[f] === v : op === "in" ? v.includes(d.data()[f]) : d.data()[f] >= v)),
    orderBy: (f) => query([...rows].sort((a, b) => a.data()[f] - b.data()[f])),
    startAfter: (doc) => query(rows.slice(rows.findIndex((d) => d.id === doc.id) + 1)),
    limit: (n) => ({...query(rows), get: async () => ({docs: rows.slice(0, n)}),
      startAfter: (doc) => query(rows.slice(rows.findIndex((d) => d.id === doc.id) + 1)).limit(n)}),
    get: async () => ({docs: rows}),
  });
  const db = {collection: (name) => name === "payments" ?
    query(docs()) : {doc: (uid) => ({get: async () => ({data: () => users[uid]})})}};
  return {
    log, payments,
    run: (now = NOW) => stopLeftoverPlayRenewals({
      db, now,
      getSubscription: async (t) => subs[t] || null,
      markUnpaid: async (t) => { log.push(`unpaid:${t}`); },
      cancel: async (t) => { log.push(`cancel:${t}`); subs[t] = {state: "SUBSCRIPTION_STATE_CANCELED", autoRenewing: false}; },
      notify: async (uid) => { log.push(`notify:${uid}`); },
      sendAlert: async () => { log.push("alert"); return {delivered: true}; },
      ...over,
    }),
  };
}

test("a failed Play renewal is stopped once the website payment is in, and only once", async () => {
  const w = world({payments: {w1: web(), g1: play(), g0: play({confirmedAt: new Date(NOW - 70 * DAY)})}});
  assert.equal((await w.run()).stopped, 1);
  assert.equal((await w.run(NOW + HOUR)).checked, 0);
  assert.deepEqual(w.log, ["cancel:tok", "notify:kid"], "two periods of one token are one subscription");
});

test("every state in which Google will charge again is stopped; the others are not", async () => {
  for (const [sub, stops] of [
    [{state: "SUBSCRIPTION_STATE_ON_HOLD"}, true],
    [{state: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD"}, true],
    [{state: "SUBSCRIPTION_STATE_PAUSED"}, true],
    [{state: "SUBSCRIPTION_STATE_ACTIVE", autoRenewing: true}, true],
    [{state: "SUBSCRIPTION_STATE_ACTIVE", autoRenewing: false}, false],
    [{state: "SUBSCRIPTION_STATE_ACTIVE", autoRenewing: null}, false],
    [{state: "SUBSCRIPTION_STATE_CANCELED"}, false],
    [{state: "SUBSCRIPTION_STATE_EXPIRED"}, false],
    [null, false],
  ]) {
    const w = world({payments: {w1: web(), g1: play()}, subs: {tok: sub}});
    assert.equal((await w.run()).stopped, stops ? 1 : 0, JSON.stringify(sub));
    assert.ok(w.payments.w1.playRenewalCheckedAt);
  }
});

test("a day pass or a top-up stops nothing", async () => {
  for (const planId of ["day_pass", "no_such_plan", undefined]) {
    const w = world({payments: {w1: web({planId}), g1: play()}});
    await w.run();
    assert.deepEqual(w.log, [], String(planId));
  }
});

test("a buyer whose current plan is not the website one is left alone", async () => {
  for (const user of [
    {subscriptionProvider: "google_play", subscriptionExpiry: new Date(NOW + DAY)},
    {subscriptionProvider: "lenco", subscriptionExpiry: new Date(NOW - DAY)},
    undefined,
  ]) {
    const w = world({payments: {w1: web(), g1: play()}, users: {kid: user}});
    await w.run();
    assert.deepEqual(w.log, []);
  }
});

test("a parent paying for one child does not stop another child's subscription", async () => {
  const payments = {
    w1: web({userId: "mum", beneficiaryUid: "kid"}),
    sibling: play({userId: "mum", beneficiaryUid: "sib", googlePlayPurchaseToken: "sibling"}),
    own: play({userId: "mum", googlePlayPurchaseToken: "mums"}),
    same: play({userId: "mum", beneficiaryUid: "kid"}),
  };
  const subs = Object.fromEntries(["sibling", "mums", "tok"].map((t) => [t, {state: "SUBSCRIPTION_STATE_ON_HOLD"}]));
  const w = world({payments, subs});
  await w.run();
  assert.deepEqual(w.log, ["cancel:tok", "notify:kid"]);
  // And a parent paying for themselves leaves the children's alone.
  const w2 = world({
    payments: {...payments, w1: web({userId: "mum"})}, users: {mum: onWeb},
    subs: {sibling: {state: "SUBSCRIPTION_STATE_ON_HOLD"}, mums: {state: "SUBSCRIPTION_STATE_ON_HOLD"}},
  });
  await w2.run();
  assert.deepEqual(w2.log, ["cancel:mums", "notify:mum"]);
});

test("a payment an admin confirmed by hand counts, but an unrelated free grant does not", async () => {
  const grant = {subscriptionProvider: "manual_override", subscriptionExpiry: new Date(NOW + 29 * DAY)};
  for (const [paymentId, log] of [["w1", ["cancel:tok", "notify:kid"]], ["other", []]]) {
    const w = world({
      payments: {w1: web({status: "confirmed"}), g1: play()}, users: {kid: {...grant, subscriptionPaymentId: paymentId}},
    });
    await w.run();
    assert.deepEqual(w.log, log);
  }
});

test("a period Google never collected is marked before it is stopped", async () => {
  const w = world({payments: {w1: web(), g1: play()}, subs: {tok: {state: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD"}}});
  await w.run();
  assert.deepEqual(w.log, ["unpaid:tok", "cancel:tok", "notify:kid"]);
});

test("one token Google will not answer for does not hide a live one", async () => {
  const w = world({
    payments: {w1: web(), g0: play({googlePlayPurchaseToken: "bad"}), g1: play()},
    getSubscription: async (t) => {
      if (t === "bad") throw new Error("Play API error 503");
      return {state: "SUBSCRIPTION_STATE_ON_HOLD"};
    },
  });
  const s = await w.run();
  assert.equal(s.stopped, 1);
  assert.equal(s.errors.length, 1);
  assert.deepEqual(w.log, ["cancel:tok", "notify:kid", "alert"]);
  assert.equal(w.payments.w1.playRenewalCheckedAt, undefined, "tried again next hour");
});

test("a failure is retried each hour, alerted once, and does not stop the others", async () => {
  let broken = true;
  const calls = [];
  const w = world({
    payments: {w1: web(), g1: play(), w2: web({userId: "b"}), g2: play({userId: "b", googlePlayPurchaseToken: "tb"})},
    users: {kid: onWeb, b: onWeb},
    subs: {tok: {state: "SUBSCRIPTION_STATE_ON_HOLD"}, tb: {state: "SUBSCRIPTION_STATE_ON_HOLD"}},
    cancel: async (t) => { if (t === "tok" && broken) throw new Error("Play said no"); calls.push(t); },
  });
  const first = await w.run();
  assert.equal(first.errors.length, 1);
  assert.deepEqual(calls, ["tb"]);
  await w.run(NOW + HOUR);
  broken = false;
  assert.equal((await w.run(NOW + 2 * HOUR)).stopped, 1);
  assert.deepEqual(w.log.filter((l) => l === "alert"), ["alert"]);
});

test("a message that fails to send does not cancel twice", async () => {
  const w = world({payments: {w1: web(), g1: play()}, notify: async () => { throw new Error("push"); }});
  const s = await w.run();
  assert.equal(s.errors.length, 0);
  assert.ok(w.payments.w1.playRenewalCheckedAt);
});

test("an old payment is not looked at, and every page is", async () => {
  const w = world({payments: {w1: web({confirmedAt: new Date(NOW - WINDOW_MS - HOUR)}), g1: play()}});
  assert.equal((await w.run()).checked, 0);
  const many = Object.fromEntries(Array.from({length: PAGE_SIZE + 3}, (_, i) => [`p${i}`, web({userId: `u${i}`})]));
  assert.equal((await world({payments: many}).run()).checked, PAGE_SIZE + 3);
});

test("the cancel call is the one Google documents", async () => {
  let seen;
  await cancelSubscription({accessToken: "at", purchaseToken: "a/b", fetchImpl: async (url, init) => {
    seen = {url, ...init};
    return {ok: true, status: 200};
  }});
  assert.equal(seen.url, "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/" +
    "com.zedexams.android/purchases/subscriptionsv2/tokens/a%2Fb:cancel");
  assert.equal(seen.method, "POST");
  assert.deepEqual(JSON.parse(seen.body), {
    cancellationContext: {cancellationType: "DEVELOPER_REQUESTED_STOP_PAYMENTS"},
  });
  for (const [status, type] of [[403, PlayConfigError], [400, Error], [500, Error]]) {
    await assert.rejects(() => cancelSubscription({accessToken: "at", purchaseToken: "t",
      fetchImpl: async () => ({ok: false, status, text: async () => "", json: async () => ({})})}), type);
  }
});

test("a subscription Google has long dropped reads as none, not as an outage", async () => {
  const get = (status) => fetchSubscriptionV2({accessToken: "at", purchaseToken: "t",
    fetchImpl: async () => ({ok: false, status, text: async () => ""})});
  assert.equal(await get(410), null);
  await assert.rejects(() => get(500));
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`  ✓ ${name}`); } catch (err) { failed += 1; console.error(`  ✗ ${name}\n    ${err.message}`); }
  }
  console.log(`\nplay renewal stop: ${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exitCode = 1;
})();
