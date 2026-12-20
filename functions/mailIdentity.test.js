"use strict";

// node functions/mailIdentity.test.js — who people see our emails from.

const assert = require("assert");
const {supportMailHeaders, SUPPORT_ADDRESS} = require("./mailIdentity");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
}

const h = supportMailHeaders("mahengamwelwa@zedexams.com", {to: "parent@example.com"});
ok("people see the email as from ZedExams Support", h.from === "\"ZedExams Support\" <support@zedexams.com>");
ok("replies go to support", h.replyTo === SUPPORT_ADDRESS);
ok("the SMTP login stays the hidden envelope sender", h.envelope && h.envelope.from === "mahengamwelwa@zedexams.com");
ok("the envelope carries the recipient", JSON.stringify(h.envelope.to) === JSON.stringify(["parent@example.com"]));
ok("no Sender header, so no 'on behalf of' line with the login address", !("sender" in h));
ok("the login address appears nowhere a reader sees",
    !h.from.includes("mahengamwelwa") && !h.replyTo.includes("mahengamwelwa"));

const many = supportMailHeaders("login@zedexams.com", {to: ["a@example.com", "B <b@example.com>"], cc: "c@example.com", bcc: ["d@example.com"]});
ok("to, cc and bcc all reach the envelope",
    JSON.stringify(many.envelope.to) === JSON.stringify(["a@example.com", "B <b@example.com>", "c@example.com", "d@example.com"]));

const self = supportMailHeaders("Support@ZedExams.com", {to: "x@example.com"});
ok("when the login already is support, no envelope override", !("envelope" in self));

const none = supportMailHeaders("", {to: "x@example.com"});
ok("no login → still from support, no envelope", none.from.includes(SUPPORT_ADDRESS) && !("envelope" in none));
ok("a bad login is ignored", !("envelope" in supportMailHeaders("not an address", {to: "x@example.com"})));

// A message's own fields win over the defaults, as the email agent spreads them.
const msg = {to: "x@example.com", subject: "s"};
const merged = {...supportMailHeaders("login@zedexams.com", msg), ...msg};
ok("spreading keeps from, replyTo and envelope", merged.from.includes(SUPPORT_ADDRESS) && merged.envelope.from === "login@zedexams.com");

// Every email a learner, parent or teacher receives must use the helper.
// These files each set their own From (the SMTP login) and a `sender` header
// that showed it again, until December 2026. Admin-only mail (opsAlert,
// Vigil, the AI cost summary, Dawn) is deliberately not on this list.
const fs = require("node:fs");
const path = require("node:path");
const CUSTOMER_MAIL = {
  "invoiceGenerator.js": 2,
  "messagingHandlers.js": 1,
  "guardianConsent/index.js": 1,
  "guardianLink/index.js": 1,
  "guardianControls/index.js": 1,
  "guardianUnlock/index.js": 1,
  "deletionFlow/index.js": 1,
  "notifications/planEndingEmails.js": 1,
  "teacherTrial/expiryReminder.js": 1,
  "emailAgent/index.js": 1,
};
for (const [file, sends] of Object.entries(CUSTOMER_MAIL)) {
  const src = fs.readFileSync(path.join(__dirname, file), "utf8");
  ok(`${file}: every send uses supportMailHeaders`,
      (src.match(/\.\.\.supportMailHeaders\(/g) || []).length === sends);
  ok(`${file}: no From, Sender or Reply-To of its own`,
      !/^\s*(from|sender|replyTo):\s*(`|senderEmail|smtpUser|user\b)/m.test(src));
}

console.log(`mailIdentity: ${passed} checks passed`);
