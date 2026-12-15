/**
 * Payment problem spotting — the watch and the admin actions against an
 * in-memory Firestore.
 *
 * What this pins:
 *   • a few failures from one person open nothing and alert nobody;
 *   • failures that add up open ONE problem and alert once; later failures
 *     join it with no second alert;
 *   • "It's fixed" closes it once, drafts one email per person (none for
 *     someone who has paid since), and the same failures never reopen it;
 *   • "Not a real problem" drafts nothing; the kill switch stops the watch.
 *
 *   node functions/incidents/paymentIncidents.test.js
 */

const assert = require("node:assert/strict");
const Module = require("node:module");

class HttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const origLoad = Module._load;
Module._load = function(request, ...rest) {
  if (request === "firebase-functions/v2/https") return {HttpsError};
  return origLoad.call(this, request, ...rest);
};

const {Timestamp} = require("firebase-admin/firestore");
const {runPaymentIncidentWatch, manageOpsIncidents} = require("./paymentIncidents");

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

const NOW = Date.UTC(2026, 11, 14, 8, 0, 0);
const MIN = 60 * 1000;

const ms = (v) => (v && typeof v.toMillis === "function" ? v.toMillis() : v);
const kind = (v) => v && typeof v === "object" && v.constructor ? v.constructor.name : "";

function apply(target, data, merge) {
  const out = merge ? {...(target || {})} : {};
  for (const [k, v] of Object.entries(data)) {
    const t = kind(v);
    if (t === "ServerTimestampTransform") out[k] = Timestamp.fromMillis(NOW);
    else if (t === "NumericIncrementTransform") out[k] = (Number(out[k]) || 0) + v.operand;
    else if (t === "DeleteTransform") delete out[k];
    else out[k] = v;
  }
  return out;
}

/** A path-keyed store: "opsIncidents/x/affected/u1" -> data. */
function fakeDb(seed = {}) {
  const store = {...seed};
  function docRef(path) {
    const id = path.split("/").pop();
    return {
      id,
      path,
      collection: (name) => colRef(`${path}/${name}`),
      async get() {
        return snapOf(path);
      },
      async set(data, opts) {
        store[path] = apply(store[path], data, opts && opts.merge);
      },
      async update(patch) {
        if (!store[path]) throw new Error("no doc");
        store[path] = apply(store[path], patch, true);
      },
    };
  }
  function snapOf(path) {
    const d = store[path];
    return {id: path.split("/").pop(), exists: !!d, data: () => d && {...d}};
  }
  function colRef(colPath, filters = [], max = Infinity) {
    return {
      doc: (id) => docRef(`${colPath}/${id}`),
      where: (field, op, value) => colRef(colPath, [...filters, {field, op, value}], max),
      orderBy: () => colRef(colPath, filters, max),
      limit: (n) => colRef(colPath, filters, n),
      async get() {
        const depth = colPath.split("/").length + 1;
        const docs = Object.keys(store)
            .filter((p) => p.startsWith(`${colPath}/`) && p.split("/").length === depth)
            .filter((p) => filters.every(({field, op, value}) => {
              const a = ms(store[p][field]);
              const b = ms(value);
              if (op === "==") return a === b;
              if (op === ">=") return a >= b;
              throw new Error(`op ${op}`);
            }))
            .slice(0, max)
            .map(snapOf);
        return {docs, empty: !docs.length, size: docs.length};
      },
    };
  }
  const db = {
    store,
    collection: (name) => colRef(name),
    async getAll(...refs) {
      return refs.map((r) => snapOf(r.path));
    },
    batch() {
      const ops = [];
      return {
        set: (ref, data, opts) => ops.push(() => ref.set(data, opts)),
        update: (ref, data) => ops.push(() => ref.update(data)),
        async commit() {
          for (const op of ops) await op();
        },
      };
    },
    async runTransaction(fn) {
      const ops = [];
      const tx = {
        get: (ref) => ref.get(),
        set: (ref, data, opts) => ops.push(() => ref.set(data, opts)),
        update: (ref, data) => ops.push(() => ref.update(data)),
      };
      const out = await fn(tx);
      for (const op of ops) await op();
      return out;
    },
  };
  return db;
}

function payment(uid, minsAgo, status, reason = "") {
  return {userId: uid, provider: "lenco", status, failureReason: reason, planName: "Pro Monthly",
    amountZMW: 59, createdAt: Timestamp.fromMillis(NOW - minsAgo * MIN)};
}

function fakeAlert() {
  const sent = [];
  const fn = async (a) => sent.push(a);
  fn.sent = sent;
  return fn;
}

function fakeDrafter() {
  const calls = [];
  const drafted = new Set();
  const fn = async ({incidentId, people}) => {
    calls.push(people.map((p) => p.uid));
    const out = {};
    for (const p of people) {
      const key = `${incidentId}_${p.uid}`;
      out[p.uid] = drafted.has(key) ? {status: "already-drafted"} : {status: "drafted", id: `incident_${key}`};
      drafted.add(key);
    }
    return out;
  };
  fn.calls = calls;
  return fn;
}

const admin = async () => ({uid: "admin1"});
const affectedOf = (db, id) => Object.keys(db.store)
    .filter((p) => p.startsWith(`opsIncidents/${id}/affected/`)).map((p) => db.store[p]);

(async () => {
  await test("one person's failures, or the payer's own mistakes, alert nobody", async () => {
    const db = fakeDb({
      "payments/a": payment("u1", 5, "failed", "Lenco 500"),
      "payments/b": payment("u1", 6, "failed", "Lenco 500"),
      "payments/c": payment("u1", 7, "failed", "Lenco 500"),
      "payments/d": payment("u2", 8, "failed", "Insufficient funds"),
      "payments/e": payment("u3", 9, "failed", "Wrong PIN"),
    });
    const alert = fakeAlert();
    const r = await runPaymentIncidentWatch({db, nowMs: NOW, alert});
    assert.equal(r.opened, null);
    assert.equal(alert.sent.length, 0);
    assert.equal(Object.keys(db.store).filter((p) => p.startsWith("opsIncidents/")).length, 0);
  });

  await test("failures that add up open one problem and alert once; later ones join it", async () => {
    const db = fakeDb({
      "payments/a": payment("u1", 30, "failed", "Lenco 500"),
      "payments/b": payment("u2", 25, "failed", "Lenco 500"),
      "payments/c": payment("u3", 20, "failed", "gateway timeout"),
      "payments/ok": payment("u9", 10, "successful"),
    });
    const alert = fakeAlert();
    const r = await runPaymentIncidentWatch({db, nowMs: NOW, alert});
    assert.equal(r.opened, "payments_20261214-0800");
    assert.equal(alert.sent.length, 1);
    assert.equal(alert.sent[0].severity, "critical");
    assert.ok(alert.sent[0].lines.some((l) => l.includes("/admin/payment-problems")));
    const inc = db.store["opsIncidents/payments_20261214-0800"];
    assert.equal(inc.status, "open");
    assert.equal(inc.failureCount, 3);
    assert.equal(inc.affectedCount, 3);
    assert.equal(db.store["opsMonitorState/paymentIncidents"].openIncidentId, "payments_20261214-0800");

    // 15 minutes later: one more failure for u1 and a new person.
    db.store["payments/f"] = payment("u1", 2, "failed", "Lenco 503");
    db.store["payments/g"] = payment("u4", 1, "failed", "Lenco 503");
    const r2 = await runPaymentIncidentWatch({db, nowMs: NOW + 15 * MIN, alert});
    assert.equal(r2.opened, null);
    assert.equal(r2.attachedTo, "payments_20261214-0800");
    assert.equal(r2.newFailures, 2);
    assert.equal(alert.sent.length, 1, "no second alert for the same problem");
    assert.equal(db.store["opsIncidents/payments_20261214-0800"].failureCount, 5);
    assert.equal(db.store["opsIncidents/payments_20261214-0800"].affectedCount, 4);
    const u1 = db.store["opsIncidents/payments_20261214-0800/affected/u1"];
    assert.deepEqual(u1.paymentIds, ["a", "f"]);
    assert.equal(u1.reason, "Lenco 503");

    // A run with nothing new changes no counts.
    const r3 = await runPaymentIncidentWatch({db, nowMs: NOW + 30 * MIN, alert});
    assert.equal(r3.newFailures, 0);
    assert.equal(db.store["opsIncidents/payments_20261214-0800"].failureCount, 5);
  });

  await test("It's fixed: closes once, drafts one email each, skips who paid since, never reopens", async () => {
    const db = fakeDb({
      "payments/a": payment("u1", 30, "failed", "Lenco 500"),
      "payments/b": payment("u2", 25, "failed", "Lenco 500"),
      "payments/c": payment("u3", 20, "failed", "Lenco 500"),
    });
    const alert = fakeAlert();
    await runPaymentIncidentWatch({db, nowMs: NOW, alert});
    const id = "payments_20261214-0800";
    // u3 paid after the failure.
    db.store["payments/u3paid"] = payment("u3", 5, "successful");

    const drafter = fakeDrafter();
    const r = await manageOpsIncidents({data: {op: "markFixed", id}},
        {db, requireAdminMfa: admin, draftEmails: drafter});
    assert.equal(r.status, "fixed");
    assert.deepEqual(drafter.calls, [["u1", "u2"]]);
    assert.equal(r.emails.drafted, 2);
    assert.equal(r.emails.paidSince, 1);
    const inc = db.store[`opsIncidents/${id}`];
    assert.equal(inc.status, "fixed");
    assert.equal(inc.closedBy, "admin1");
    assert.equal(db.store[`opsIncidents/${id}/affected/u3`].email.status, "paid-since");
    assert.equal(db.store[`opsIncidents/${id}/affected/u1`].email.draftId, `incident_${id}_u1`);
    assert.equal(db.store["opsMonitorState/paymentIncidents"].openIncidentId, null);

    // Pressing it again is refused; drafting again makes no new drafts.
    await assert.rejects(manageOpsIncidents({data: {op: "markFixed", id}},
        {db, requireAdminMfa: admin, draftEmails: drafter}), /already fixed/);
    const again = await manageOpsIncidents({data: {op: "redraft", id}},
        {db, requireAdminMfa: admin, draftEmails: drafter});
    assert.equal(again.emails.drafted, 0);
    assert.equal(again.emails.alreadyDrafted, 2);

    // The same failures are still in the window, but they do not reopen it.
    const r2 = await runPaymentIncidentWatch({db, nowMs: NOW + 15 * MIN, alert});
    assert.equal(r2.opened, null);
    assert.equal(alert.sent.length, 1);
  });

  await test("Not a real problem: closes with no emails", async () => {
    const db = fakeDb({
      "payments/a": payment("u1", 30, "failed", "Lenco 500"),
      "payments/b": payment("u2", 25, "failed", "Lenco 500"),
      "payments/c": payment("u3", 20, "failed", "Lenco 500"),
    });
    await runPaymentIncidentWatch({db, nowMs: NOW, alert: fakeAlert()});
    const drafter = fakeDrafter();
    const r = await manageOpsIncidents({data: {op: "dismiss", id: "payments_20261214-0800"}},
        {db, requireAdminMfa: admin, draftEmails: drafter});
    assert.equal(r.status, "dismissed");
    assert.equal(drafter.calls.length, 0);
    assert.equal(affectedOf(db, "payments_20261214-0800").every((a) => !a.email), true);
    await assert.rejects(manageOpsIncidents({data: {op: "redraft", id: "payments_20261214-0800"}},
        {db, requireAdminMfa: admin, draftEmails: drafter}), /marked fixed/);
  });

  await test("bad input and the kill switch", async () => {
    const db = fakeDb({
      "agentControl/paymentIncidentWatch": {paused: true},
      "payments/a": payment("u1", 30, "failed", "Lenco 500"),
      "payments/b": payment("u2", 25, "failed", "Lenco 500"),
      "payments/c": payment("u3", 20, "failed", "Lenco 500"),
    });
    const alert = fakeAlert();
    const r = await runPaymentIncidentWatch({db, nowMs: NOW, alert});
    assert.deepEqual(r, {ran: false, reason: "paused"});
    assert.equal(alert.sent.length, 0);
    await assert.rejects(manageOpsIncidents({data: {op: "markFixed", id: "../x"}},
        {db, requireAdminMfa: admin}), /problem id/);
    await assert.rejects(manageOpsIncidents({data: {op: "markFixed", id: "nope"}},
        {db, requireAdminMfa: admin}), /no longer exists/);
    await assert.rejects(manageOpsIncidents({data: {op: "explode", id: "nope"}},
        {db, requireAdminMfa: admin}), /Unknown operation/);
    const denied = async () => {
      throw new HttpsError("permission-denied", "Admins only.");
    };
    await assert.rejects(manageOpsIncidents({data: {op: "markFixed", id: "x"}},
        {db, requireAdminMfa: denied}), /Admins only/);
  });

  console.log(`\n${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
