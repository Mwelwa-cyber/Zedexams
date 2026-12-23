"use strict";

/**
 * npm run test:subscription-expiry-reminder
 *
 * Pure decision tests for subscriptionExpiryReminderCore.js — PAY-001,
 * Limit 2 (BUG_REPORT.md): a guardian-funded subscription's expiry reminder
 * must reach the guardian who pays, not the child who cannot.
 */

const assert = require("node:assert");
const {guardianUidFor, resolveExpiryReminderTarget} = require("./subscriptionExpiryReminderCore");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
}

// ── guardianUidFor ──────────────────────────────────────────────────────
ok(
    "no field at all — self-funded, no guardian",
    guardianUidFor({}, "u_child") === null,
);
ok(
    "guardian uid present — redirected",
    guardianUidFor({subscriptionGrantedByGuardian: "u_parent"}, "u_child") === "u_parent",
);
ok(
    "guardian uid equal to the account's own uid — refused, not a loop",
    guardianUidFor({subscriptionGrantedByGuardian: "u_child"}, "u_child") === null,
);
ok(
    "non-string value is ignored",
    guardianUidFor({subscriptionGrantedByGuardian: 123}, "u_child") === null,
);
ok(
    "blank string is ignored",
    guardianUidFor({subscriptionGrantedByGuardian: "   "}, "u_child") === null,
);
ok(
    "whitespace is trimmed",
    guardianUidFor({subscriptionGrantedByGuardian: "  u_parent  "}, "u_child") === "u_parent",
);

// ── resolveExpiryReminderTarget: self-funded ────────────────────────────
{
  const t = resolveExpiryReminderTarget({
    uid: "u_self", data: {}, days: 2, dateKey: "2026-08-31",
  });
  ok("self-funded addresses the account itself", t.recipientUid === "u_self");
  ok("self-funded is not guardian-routed", t.guardianRouted === false);
  ok("self-funded body reads 'Your'", /^Your plan ends in 2 days\./.test(t.body));
  ok("self-funded action points at the learner's own subscription page", t.action.url === "/my-subscription");
  ok("self-funded dedupe key carries the account's own uid", t.dedupeKey === "expiry-2026-08-31-u_self");
}

// ── resolveExpiryReminderTarget: guardian-funded ────────────────────────
{
  const t = resolveExpiryReminderTarget({
    uid: "u_child",
    data: {subscriptionGrantedByGuardian: "u_parent", displayName: "Milton Phiri"},
    days: 1,
    dateKey: "2026-08-31",
  });
  ok("guardian-funded addresses the GUARDIAN, not the child", t.recipientUid === "u_parent");
  ok("guardian-funded is flagged as routed", t.guardianRouted === true);
  ok("guardian-funded body names the child", t.body.startsWith("Milton Phiri's plan ends in 1 day."));
  ok("guardian-funded action opens the app, not the retired family plan page", t.action.url === "/");
  // Keyed on the CHILD's uid so a guardian with two children due the same
  // day gets two distinct notifications rather than a deduped one.
  ok("guardian-funded dedupe key carries the CHILD's uid", t.dedupeKey === "expiry-2026-08-31-u_child");
}

// ── resolveExpiryReminderTarget: guardian-funded, no display name ───────
{
  const t = resolveExpiryReminderTarget({
    uid: "u_child2",
    data: {subscriptionGrantedByGuardian: "u_parent2"},
    days: 3,
    dateKey: "2026-08-31",
  });
  ok("missing child name falls back to a generic subject", t.body.startsWith("The plan ends in 3 days."));
}

// ── A guardian with two children due the same day is not deduped ───────
{
  const a = resolveExpiryReminderTarget({
    uid: "u_child_a", data: {subscriptionGrantedByGuardian: "u_parent3"}, days: 1, dateKey: "2026-08-31",
  });
  const b = resolveExpiryReminderTarget({
    uid: "u_child_b", data: {subscriptionGrantedByGuardian: "u_parent3"}, days: 1, dateKey: "2026-08-31",
  });
  ok("both route to the same guardian", a.recipientUid === b.recipientUid);
  ok("but carry different dedupe keys", a.dedupeKey !== b.dedupeKey);
}

// ── A plan paid from a guardian pay link is recognised from its payment ─
{
  const {isGuardianLinkFunded} = require("./subscriptionExpiryReminderCore");
  ok("link payment is recognised", isGuardianLinkFunded({guardianRequestId: "abc123"}) === true);
  ok("ordinary payment is not", isGuardianLinkFunded({userId: "u1"}) === false);
  ok("blank id is not", isGuardianLinkFunded({guardianRequestId: "  "}) === false);
  ok("missing payment is not", isGuardianLinkFunded(null) === false);
}

// ── Nobody is told to renew a plan that renews itself or was stopped ────
{
  const {renewalReminderUnwanted} = require("./subscriptionExpiryReminderCore");
  ok("Google Play auto-renewing is left alone", renewalReminderUnwanted({googlePlayAutoRenewing: true}) === true);
  ok("set to stop is left alone", renewalReminderUnwanted({cancelAtPeriodEnd: true}) === true);
  ok("Google Play with auto-renew off is reminded", renewalReminderUnwanted({googlePlayAutoRenewing: false}) === false);
  ok("an ordinary plan is reminded", renewalReminderUnwanted({premium: true}) === false);
  ok("the Google Play plan itself is left alone", renewalReminderUnwanted(
      {googlePlayAutoRenewing: true, subscriptionProvider: "google_play"}) === true);
  ok("an old Play flag does not silence a mobile-money plan", renewalReminderUnwanted(
      {googlePlayAutoRenewing: true, subscriptionProvider: "lenco"}) === false);

  // Both senders must ask. Text-level: neither has a fake that runs them.
  const fs = require("node:fs");
  const path = require("node:path");
  for (const file of ["reminderCrons.js", "../messagingHandlers.js"]) {
    const src = fs.readFileSync(path.join(__dirname, file), "utf8");
    ok(`${file} skips those accounts`, /if \(renewalReminderUnwanted\((data|user)\)\)/.test(src));
  }
}

console.log(`${passed} assertions passed (subscriptionExpiryReminderCore).`);
