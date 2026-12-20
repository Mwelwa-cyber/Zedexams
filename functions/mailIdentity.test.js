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

// Receipts (invoiceGenerator.js) used their own From: the SMTP login, with a
// `sender` header that showed it again. Both sends must use the helper.
const fs = require("node:fs");
const path = require("node:path");
const invoiceSrc = fs.readFileSync(path.join(__dirname, "invoiceGenerator.js"), "utf8");
ok("both receipt emails use supportMailHeaders",
    (invoiceSrc.match(/\.\.\.supportMailHeaders\(/g) || []).length === 2);
ok("receipt emails set no From, Sender or Reply-To of their own",
    !/\b(from|sender|replyTo):\s*[`'"$a-zA-Z]/.test(invoiceSrc.replace(/envelope[^\n]*/g, "")));

console.log(`mailIdentity: ${passed} checks passed`);
