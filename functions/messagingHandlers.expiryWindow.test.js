"use strict";
// node functions/messagingHandlers.expiryWindow.test.js
//
// sendExpiryReminders pages 200 users. With only an upper bound on
// subscriptionExpiry the scan returns the oldest expiries first, so a backlog
// of long-lapsed premium accounts filled every page and nobody inside the
// reminder window was reached. Text-level because the handler is built from
// injected Firestore deps with no fake that runs real range ordering.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const src = fs.readFileSync(path.join(__dirname, "messagingHandlers.js"), "utf8");
const start = src.indexOf("sendExpiryReminders:");
assert.ok(start > 0, "sendExpiryReminders not found");
const body = src.slice(start, start + 4000);
const qStart = body.indexOf("const snap = await db.collection(\"users\")");
assert.ok(qStart >= 0, "expiry query not found");
const query = body.slice(qStart, body.indexOf(".get()", qStart));

assert.match(query, /\.where\("subscriptionExpiry",\s*">=",\s*Timestamp\.fromDate\(lapsedCutoff\)\)/,
  "the lower bound of the reminder window must be in the query, not filtered after the page");
assert.match(query, /\.where\("subscriptionExpiry",\s*"<=",\s*Timestamp\.fromDate\(futureCutoff\)\)/);
assert.match(query, /\.limit\(\d+\)/);
// The same second-factor bar as the other admin callables (both WhatsApp ones).
assert.equal(src.match(/await assertAdminSecondFactor\(request, \{actorRole: role\}\)/g).length, 2);

// The words: the plan's real name, the plan page, and no request for a
// screenshot (payments switch the plan on by themselves).
const {renewalMessage} = require("./messagingHandlers");
const own = renewalMessage({
  recipientName: "Chanda Mwale", planId: "monthly", expiryStr: "28 December 2026", isLapsed: false,
});
assert.match(own, /^Hi Chanda! Your ZedExams Monthly plan ends on 28 December 2026\./);
// The only link in the message, whole.
const links = (message) => message.match(/https?:\/\/\S+/g);
assert.deepEqual(links(own), ["https://zedexams.com/my-subscription"]);
assert.doesNotMatch(own, /screenshot|_/);
const teacher = renewalMessage({planId: "pro_monthly", isTeacher: true, expiryStr: "1 January 2027", isLapsed: true});
assert.match(teacher, /^Hi there! Your ZedExams Pro · Monthly plan ended on/);
assert.deepEqual(links(teacher), ["https://zedexams.com/teacher/subscription"]);
const child = renewalMessage({
  recipientName: "Mary Banda", childName: "Milton Banda", aboutChild: true, planId: "day_pass",
  expiryStr: "1 January 2027", isLapsed: false,
});
assert.match(child, /^Hi Mary! Milton's ZedExams Day pass ends on/);
assert.match(child, /sign in to their account at/);
assert.match(renewalMessage({planId: "gone", expiryStr: "x", isLapsed: false}), /Your ZedExams plan ends/);
console.log("expiry-reminder-window: all assertions passed");
