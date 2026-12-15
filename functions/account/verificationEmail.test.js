"use strict";

// node functions/account/verificationEmail.test.js
// The sign-up verification email sent from ZedExams Support.

const assert = require("assert");
const {
  VERIFY_COOLDOWN_MS,
  VERIFY_MAX_PER_DAY,
  decideVerificationSend,
  nextVerificationRecord,
  buildVerificationEmail,
} = require("./verificationEmailCore");
const {buildSendVerificationEmailHandler} = require("./verificationEmail");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
}

const NOW = Date.parse("2026-12-15T10:00:00Z");

// ── decideVerificationSend ───────────────────────────────────────────
ok("no record: allowed", decideVerificationSend(null, NOW).allowed === true);
{
  const d = decideVerificationSend({lastSentAt: NOW - 10 * 1000}, NOW);
  ok("sent 10s ago: cooldown", !d.allowed && d.reason === "cooldown");
  ok("cooldown says how long to wait", d.retryAfterSec === 50);
}
ok("sent just over a minute ago: allowed",
    decideVerificationSend({lastSentAt: NOW - VERIFY_COOLDOWN_MS - 1}, NOW).allowed);
ok("a Firestore-style timestamp is read",
    !decideVerificationSend({lastSentAt: {toMillis: () => NOW - 1000}}, NOW).allowed);
{
  const d = decideVerificationSend({day: "2026-12-15", sentToday: VERIFY_MAX_PER_DAY}, NOW);
  ok("daily ceiling reached: blocked", !d.allowed && d.reason === "daily-cap");
}
ok("yesterday's count does not block today",
    decideVerificationSend({day: "2026-12-14", sentToday: 99}, NOW).allowed);
ok("a failed attempt alone does not start a cooldown",
    decideVerificationSend({lastStatus: "failed", lastAttemptAt: NOW - 1000, lastSentAt: null}, NOW).allowed);

// ── nextVerificationRecord ───────────────────────────────────────────
{
  const r = nextVerificationRecord(null, {now: NOW, status: "sent"}, "TS");
  ok("sent: counted", r.sentToday === 1 && r.lastSentAt === "TS" && r.lastStatus === "sent");
  ok("sent: no error kept", r.lastError === null && r.lastFailedStage === null);
  const f = nextVerificationRecord(r, {now: NOW, status: "failed", stage: "smtp", error: "550 denied"}, "TS2");
  ok("failed: not counted", f.sentToday === 1);
  ok("failed: keeps the last good send time", f.lastSentAt === "TS");
  ok("failed: stage and error kept for the admin", f.lastFailedStage === "smtp" && f.lastError === "550 denied");
}

// ── buildVerificationEmail ───────────────────────────────────────────
{
  const e = buildVerificationEmail({
    link: "https://zedexams.com/auth/action?mode=verifyEmail&oobCode=abc",
    displayName: "Chanda <b>Mwale</b>",
    recipientEmail: "chanda@example.com",
  });
  ok("subject names ZedExams", /ZedExams/.test(e.subject));
  ok("text carries the link", e.text.includes("oobCode=abc"));
  ok("html escapes the link's ampersand", e.html.includes("mode=verifyEmail&amp;oobCode=abc"));
  ok("html escapes the name", !e.html.includes("<b>") && e.html.includes("Hi Chanda"));
}

// ── handler ──────────────────────────────────────────────────────────
class FakeHttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function harness({authUser, profile, sendFails = false, linkFails = false}) {
  const writes = [];
  const sent = [];
  const userDoc = {
    get: async () => ({exists: !!profile, data: () => profile}),
    update: async (v) => {
      writes.push(v);
    },
  };
  const handler = buildSendVerificationEmailHandler({
    HttpsError: FakeHttpsError,
    getAuth: () => ({
      getUser: async () => authUser,
      generateEmailVerificationLink: async (email) => {
        if (linkFails) throw Object.assign(new Error("quota"), {code: "auth/quota-exceeded"});
        return `https://zedexams.com/auth/action?mode=verifyEmail&oobCode=x&e=${email}`;
      },
    }),
    getFirestore: () => ({collection: () => ({doc: () => userDoc})}),
    serverTimestamp: () => "SERVER_TS",
    smtpUser: () => "login@zedexams.com",
    createTransport: () => ({
      sendMail: async (m) => {
        if (sendFails) throw Object.assign(new Error("relay denied"), {responseCode: 550});
        sent.push(m);
      },
    }),
    now: () => NOW,
  });
  return {handler, writes, sent};
}

async function rejects(promise, code) {
  try {
    await promise;
  } catch (err) {
    return err.code === code;
  }
  return false;
}

(async () => {
  const unverified = {uid: "u1", email: "learner@example.com", emailVerified: false};

  {
    const {handler} = harness({authUser: unverified, profile: {}});
    ok("signed-out caller refused", await rejects(handler({}), "unauthenticated"));
  }
  {
    const {handler, writes, sent} = harness({authUser: unverified, profile: {displayName: "Mutale Banda"}});
    const res = await handler({auth: {uid: "u1"}, data: {email: "someone-else@example.com"}});
    ok("sent", res.status === "sent");
    ok("one email", sent.length === 1);
    ok("goes to the account's own address, never one from the request", sent[0].to === "learner@example.com");
    ok("from ZedExams Support", sent[0].from === "\"ZedExams Support\" <support@zedexams.com>");
    ok("SMTP login is only the envelope sender", sent[0].envelope.from === "login@zedexams.com");
    ok("greets by first name", sent[0].text.startsWith("Hi Mutale,"));
    ok("records the send", writes.length === 1 && writes[0].verificationEmail.lastStatus === "sent");
  }
  {
    const {handler, sent, writes} = harness({authUser: {...unverified, emailVerified: true}, profile: {}});
    const res = await handler({auth: {uid: "u1"}});
    ok("already verified: nothing sent", res.status === "already-verified" && sent.length === 0 && writes.length === 0);
  }
  {
    const {handler} = harness({authUser: {...unverified, email: ""}, profile: {}});
    ok("no email: failed-precondition", await rejects(handler({auth: {uid: "u1"}}), "failed-precondition"));
  }
  {
    const {handler, sent} = harness({
      authUser: unverified,
      profile: {verificationEmail: {lastSentAt: NOW - 5000, day: "2026-12-15", sentToday: 1}},
    });
    ok("cooldown: resource-exhausted", await rejects(handler({auth: {uid: "u1"}}), "resource-exhausted"));
    ok("cooldown: nothing sent", sent.length === 0);
  }
  {
    const {handler, writes} = harness({authUser: unverified, profile: {}, sendFails: true});
    ok("SMTP refusal: internal (client falls back to Firebase)",
        await rejects(handler({auth: {uid: "u1"}}), "internal"));
    const v = writes[0] && writes[0].verificationEmail;
    ok("SMTP refusal recorded with its stage", v && v.lastStatus === "failed" && v.lastFailedStage === "smtp");
    ok("SMTP refusal keeps the server's reason", v && /550/.test(v.lastError));
  }
  {
    const {handler, writes} = harness({authUser: unverified, profile: {}, linkFails: true});
    ok("link failure: internal", await rejects(handler({auth: {uid: "u1"}}), "internal"));
    ok("link failure recorded", writes[0].verificationEmail.lastFailedStage === "generate-link");
  }
  {
    const {handler, writes, sent} = harness({authUser: unverified, profile: null});
    const res = await handler({auth: {uid: "u1"}});
    ok("no profile yet: still sends", res.status === "sent" && sent.length === 1);
    ok("no profile yet: never creates a users stub", writes.length === 0);
  }

  console.log(`verificationEmail: ${passed} checks passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
