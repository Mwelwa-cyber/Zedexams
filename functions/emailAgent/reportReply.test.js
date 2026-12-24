/**
 * Replying to a report from /admin/reports — against an in-memory Firestore
 * and a fake mailer. No real email is sent.
 *
 * What this pins:
 *   • the reply goes to the address ON THE REPORT, and only when the page
 *     sent the same address (the one the admin saw);
 *   • child safety reports are never answered by email from here;
 *   • a double press sends one email;
 *   • what was sent, by whom and when is recorded on the report;
 *   • a mail failure is recorded and the report can be retried.
 *
 *   node functions/emailAgent/reportReply.test.js
 */

const assert = require("node:assert/strict");
const {Timestamp} = require("firebase-admin/firestore");
const {validateReportReply, sendReportReply, SUBJECT, FEEDBACK_SUBJECT, STALE_SENDING_MS} = require("./reportReply");

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

const NOW = Date.parse("2026-12-14T14:00:00Z");

function applyPatch(doc, patch) {
  for (const [key, v] of Object.entries(patch)) {
    const parts = key.split(".");
    const k = parts.pop();
    let t = doc;
    for (const p of parts) t = t[p] = (t[p] && typeof t[p] === "object") ? t[p] : {};
    if (v && v.constructor && v.constructor.name === "ArrayUnionTransform") {
      t[k] = [...(Array.isArray(t[k]) ? t[k] : []), ...v.elements];
    } else {
      t[k] = v;
    }
  }
}

function fakeDb(docs, inbox = "contactMessages") {
  const store = Object.fromEntries(Object.entries(docs).map(([id, d]) => [id, {...d}]));
  const ref = (id) => ({
    id,
    async get() {
      return {exists: !!store[id], data: () => store[id]};
    },
    async update(patch) {
      applyPatch(store[id], patch);
    },
  });
  return {
    store,
    collection: (name) => {
      assert.equal(name, inbox);
      return {doc: ref};
    },
    async runTransaction(fn) {
      return fn({get: (r) => r.get(), update: (r, patch) => applyPatch(store[r.id], patch)});
    },
  };
}

function fakeMailer({fail = false} = {}) {
  const sent = [];
  return {
    sent,
    async send(msg) {
      if (fail) throw new Error("SMTP said no");
      sent.push(msg);
    },
  };
}

const REPORT = {name: "Test Person", email: "reporter@example.com", message: "paid but locked",
  source: "teacher-help-report", status: "new"};

(async () => {
  console.log("report reply — validate");

  await test("a good reply goes to the report's own address", () => {
    const d = validateReportReply(REPORT, {text: "  Hi, fixed now.  ", to: "Reporter@Example.com"}, NOW);
    assert.equal(d.ok, true);
    assert.equal(d.to, "reporter@example.com");
    assert.equal(d.subject, SUBJECT);
    assert.equal(d.text, "Hi, fixed now.");
  });
  await test("refuses when the page's address differs from the report", () => {
    assert.equal(validateReportReply(REPORT, {text: "x", to: "someone@else.com"}).reason, "recipient-changed");
    assert.equal(validateReportReply(REPORT, {text: "x"}).reason, "recipient-changed");
  });
  await test("refuses child safety reports", () => {
    assert.equal(validateReportReply({...REPORT, category: "child_safety"}, {text: "x", to: REPORT.email}).reason,
        "child-safety-no-email");
    assert.equal(validateReportReply({...REPORT, source: "learner-wrong-guardian"}, {text: "x", to: REPORT.email}).reason,
        "child-safety-no-email");
  });
  await test("refuses empty, too long, no address, missing report", () => {
    assert.equal(validateReportReply(REPORT, {text: "   ", to: REPORT.email}).reason, "empty-text");
    assert.equal(validateReportReply(REPORT, {text: "x".repeat(5001), to: REPORT.email}).reason, "text-too-long");
    assert.equal(validateReportReply({...REPORT, email: ""}, {text: "x", to: ""}).reason, "report-has-no-email");
    assert.equal(validateReportReply(null, {text: "x", to: REPORT.email}).reason, "report-not-found");
  });
  await test("a send in progress blocks a second one; a stale one does not", () => {
    const sending = {...REPORT, reply: {state: "sending", startedAt: Timestamp.fromMillis(NOW - 1000)}};
    assert.equal(validateReportReply(sending, {text: "x", to: REPORT.email}, NOW).reason, "reply-already-sending");
    const stale = {...REPORT, reply: {state: "sending", startedAt: Timestamp.fromMillis(NOW - STALE_SENDING_MS - 1)}};
    assert.equal(validateReportReply(stale, {text: "x", to: REPORT.email}, NOW).ok, true);
  });

  console.log("report reply — send");

  await test("sends once and records what was sent", async () => {
    const db = fakeDb({r1: REPORT});
    const mailer = fakeMailer();
    const r = await sendReportReply({db, id: "r1", text: "Hi, sorted.", to: REPORT.email, mailer, sentBy: "admin1", nowMs: NOW});
    assert.equal(r.status, "sent");
    assert.equal(mailer.sent.length, 1);
    assert.deepEqual(mailer.sent[0], {to: "reporter@example.com", subject: SUBJECT, text: "Hi, sorted."});
    const doc = db.store.r1;
    assert.equal(doc.reply.state, "sent");
    assert.equal(doc.reply.text, "Hi, sorted.");
    assert.equal(doc.reply.sentBy, "admin1");
    assert.equal(doc.replyHistory.length, 1);
    assert.equal(doc.status, "new", "the report's own status is left for the admin to set");
    assert.equal(doc.message, "paid but locked");
  });

  await test("a second send while the first is in flight is refused", async () => {
    const db = fakeDb({r2: {...REPORT, reply: {state: "sending", startedAt: Timestamp.fromMillis(NOW)}}});
    const mailer = fakeMailer();
    const r = await sendReportReply({db, id: "r2", text: "x", to: REPORT.email, mailer, sentBy: "a", nowMs: NOW});
    assert.equal(r.status, "refused");
    assert.equal(r.reason, "reply-already-sending");
    assert.equal(mailer.sent.length, 0);
  });

  await test("a follow-up reply after a sent one is kept in the history", async () => {
    const db = fakeDb({r3: REPORT});
    const mailer = fakeMailer();
    await sendReportReply({db, id: "r3", text: "one", to: REPORT.email, mailer, sentBy: "a", nowMs: NOW});
    await sendReportReply({db, id: "r3", text: "two", to: REPORT.email, mailer, sentBy: "a", nowMs: NOW + 1});
    assert.equal(mailer.sent.length, 2);
    assert.deepEqual(db.store.r3.replyHistory.map((h) => h.text), ["one", "two"]);
    assert.equal(db.store.r3.reply.text, "two");
  });

  await test("a mail failure is recorded and can be retried", async () => {
    const db = fakeDb({r4: REPORT});
    const r = await sendReportReply({db, id: "r4", text: "x", to: REPORT.email, mailer: fakeMailer({fail: true}),
      sentBy: "a", nowMs: NOW});
    assert.equal(r.status, "failed");
    assert.equal(db.store.r4.reply.state, "failed");
    assert.ok(!db.store.r4.replyHistory);
    const again = await sendReportReply({db, id: "r4", text: "x", to: REPORT.email, mailer: fakeMailer(),
      sentBy: "a", nowMs: NOW});
    assert.equal(again.status, "sent");
  });

  await test("a child safety report sends nothing", async () => {
    const db = fakeDb({r5: {...REPORT, category: "child_safety"}});
    const mailer = fakeMailer();
    const r = await sendReportReply({db, id: "r5", text: "x", to: REPORT.email, mailer, sentBy: "a", nowMs: NOW});
    assert.equal(r.status, "refused");
    assert.equal(mailer.sent.length, 0);
    assert.ok(!db.store.r5.reply);
  });

  console.log("suggestion reply");

  const IDEA = {uid: "u1", name: "Test Person", email: "reporter@example.com", message: "more games please", status: "new"};
  const send = (db, mailer, extra) => sendReportReply({db, id: "f1", text: "Thank you.", to: IDEA.email, mailer,
    sentBy: "a", nowMs: NOW, kind: "feedback", accountEmail: async () => "Reporter@example.com", ...extra});

  await test("a suggestion is answered at the account's own address", async () => {
    const db = fakeDb({f1: IDEA}, "feedback");
    const mailer = fakeMailer();
    assert.equal((await send(db, mailer)).status, "sent");
    assert.deepEqual(mailer.sent[0], {to: "reporter@example.com", subject: FEEDBACK_SUBJECT, text: "Thank you."});
    assert.equal(db.store.f1.reply.state, "sent");
    assert.equal(db.store.f1.status, "new");
  });
  await test("an address that is not the account's, a deleted account, or a failed lookup sends nothing", async () => {
    const mailer = fakeMailer();
    for (const accountEmail of [async () => "other@example.com", async () => null, async () => {
      throw new Error("auth is down");
    }]) {
      const db = fakeDb({f1: IDEA}, "feedback");
      assert.equal((await send(db, mailer, {accountEmail})).status, "refused");
      assert.ok(!db.store.f1.reply);
    }
    assert.equal(mailer.sent.length, 0);
  });

  console.log(`\n${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
