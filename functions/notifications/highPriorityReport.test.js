/**
 * High priority report alerts — which reports email the admins, what the
 * email says, and that a redelivered trigger never emails twice.
 * No real email is sent: the alert sender is a fake that records calls.
 *
 *   node functions/notifications/highPriorityReport.test.js
 */

const assert = require("node:assert/strict");
const Module = require("node:module");

// CI's coverage job runs with ROOT deps only; the trigger module needs just
// these two shapes from firebase-functions at load time.
const origLoad = Module._load;
Module._load = function(request, ...rest) {
  if (request === "firebase-functions/v2/firestore") return {onDocumentCreated: (opts, fn) => ({opts, fn})};
  if (request === "firebase-functions/params") return {defineSecret: (name) => ({name, value: () => ""})};
  return origLoad.call(this, request, ...rest);
};

const {
  isHighPriorityReport,
  buildHighPriorityReportAlert,
  REPORTS_URL,
} = require("./highPriorityReportCore");
const {
  emailHighPriorityReport,
  onContactMessageCreatedNotifyAdmins,
} = require("./adminNotificationTriggers");

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

function fakeRef(initial) {
  const state = {doc: initial ? {...initial} : null};
  const ref = {
    state,
    firestore: {
      async runTransaction(fn) {
        return fn({
          get: async () => ({exists: !!state.doc, data: () => state.doc}),
          update: (_r, patch) => Object.assign(state.doc, patch),
        });
      },
    },
  };
  return ref;
}

(async () => {
  console.log("high priority reports — which ones");

  await test("Banda's paid-but-locked message is high priority (billing)", () => {
    assert.equal(isHighPriorityReport({
      message: "Kindly help am failing to generate a document it keeps on saying that I need to pay for it which I already did",
      source: "teacher-help-report",
    }), true);
  });
  await test("an upset or blocked message is high priority", () => {
    assert.equal(isHighPriorityReport({message: "I can't login since yesterday"}), true);
  });
  await test("a child safety report is always alerted", () => {
    assert.equal(isHighPriorityReport({message: "hello", category: "child_safety"}), true);
    assert.equal(isHighPriorityReport({message: "hello", source: "learner-wrong-guardian"}), true);
  });
  await test("a calm feature idea is not", () => {
    assert.equal(isHighPriorityReport({message: "Hope", source: "settings-report"}), false);
    assert.equal(isHighPriorityReport({message: "dark mode would be nice"}), false);
  });
  await test("nothing in, nothing out", () => {
    assert.equal(isHighPriorityReport(null), false);
  });

  console.log("high priority reports — the email");

  await test("names the sender, carries their words and the inbox link", () => {
    const a = buildHighPriorityReportAlert({
      messageId: "m1",
      data: {name: "Banda Daniel", email: "b@example.com", phone: "+260900000000", role: "parent",
        source: "teacher-help-report", message: "paid but still asked to pay"},
    });
    assert.equal(a.title, "High priority report from Banda Daniel");
    assert.equal(a.severity, "warning");
    assert.ok(a.lines.includes("paid but still asked to pay"));
    assert.ok(a.lines.some((l) => l.includes("b@example.com") && l.includes("+260900000000")));
    assert.ok(a.lines.some((l) => l.includes(REPORTS_URL)));
    assert.ok(a.lines.some((l) => l.includes("m1")));
  });
  await test("a child safety report is critical with its own title", () => {
    const a = buildHighPriorityReportAlert({messageId: "m2", data: {category: "child_safety", message: "x"}});
    assert.equal(a.title, "Child safety report from Someone");
    assert.equal(a.severity, "critical");
  });

  console.log("high priority reports — sending once");

  await test("emails once, with no second bell item, and stamps the report", async () => {
    const calls = [];
    const ref = fakeRef({message: "refund please"});
    const r = await emailHighPriorityReport({
      ref, messageId: "m3", data: ref.state.doc, smtpUser: "hello@zedexams.com",
      sendAlert: async (args) => {
        calls.push(args); return {delivered: true};
      },
    });
    assert.equal(r.sent, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].inApp, false);
    assert.equal(calls[0].fallbackSender, "hello@zedexams.com");
    assert.ok(ref.state.doc.highPriorityAlertAt instanceof Date);
  });
  await test("a redelivered trigger sends nothing", async () => {
    const calls = [];
    const ref = fakeRef({message: "refund please", highPriorityAlertAt: new Date()});
    const r = await emailHighPriorityReport({
      ref, messageId: "m4", data: ref.state.doc,
      sendAlert: async (args) => {
        calls.push(args); return {delivered: true};
      },
    });
    assert.equal(r.skipped, "already-alerted");
    assert.equal(calls.length, 0);
  });
  await test("a mail failure never throws", async () => {
    const ref = fakeRef({message: "refund please"});
    const r = await emailHighPriorityReport({
      ref, messageId: "m5", data: ref.state.doc,
      sendAlert: async () => {
        throw new Error("smtp down");
      },
    });
    assert.equal(r.sent, false);
  });

  await test("the trigger binds the SMTP + ops webhook secrets and stays in africa-south1", () => {
    const {opts} = onContactMessageCreatedNotifyAdmins;
    assert.equal(opts.region, "africa-south1");
    assert.deepEqual(opts.secrets.map((s) => s.name), ["EMAIL_SMTP_USER", "EMAIL_SMTP_PASSWORD", "OPS_ALERT_WEBHOOK_URL"]);
  });

  console.log(`\n${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
