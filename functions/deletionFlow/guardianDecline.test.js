"use strict";

/** Run: npm run test:guardian-decline-deletion */

const assert = require("node:assert/strict");
const {deniedRecord, restoredRecord} = require("../guardianConsent/consentRecord");
const core = require("./guardianDeclineCore");

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2027-01-31T03:00:00Z");
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** A learner exactly as the decline handler leaves one. */
const declined = (id, dueMs, over = {}) => ({
  id, role: "learner",
  ...deniedRecord({now: dueMs - 30 * DAY, deletionAt: new Date(dueMs)}),
  ...over,
});
const warned = (id, dueMs, atMs, over = {}) =>
  declined(id, dueMs, {declineDeletionWarning: {dueMs, atMs}, ...over});

function world(users, over = {}) {
  const store = new Map(users.map((u) => [u.id, u]));
  const log = [];
  return {
    store, log,
    run: (now) => core.runGuardianDeclineSweep({
      now,
      listDue: async (cutoff, after, limit) => {
        const rows = [...store.values()]
            .filter((u) => u.scheduledDeletionAt && u.scheduledDeletionAt.getTime() <= cutoff)
            .sort((a, b) => a.scheduledDeletionAt - b.scheduledDeletionAt);
        const from = after ? rows.findIndex((u) => u.id === after.id) + 1 : 0;
        return rows.slice(from, from + limit);
      },
      readUser: async (uid) => store.get(uid) || null,
      saveWarning: async (uid, w) => { store.set(uid, {...store.get(uid), declineDeletionWarning: w}); },
      sendAlert: async (alert) => { log.push(`alert:${alert.lines.length - 1}`); return {delivered: true}; },
      purge: async (uid) => { log.push(`purge:${uid}`); store.delete(uid); },
      recordDeleted: async (uid) => { log.push(`audit:${uid}`); },
      ...over,
    }),
  };
}

test("over 30 days: silent, one warning five days before, deleted on day 30", async () => {
  const start = NOW;
  const w = world([declined("kid", start + 30 * DAY)]);
  const seen = [];
  for (let day = 0; day <= 31; day += 1) {
    const s = await w.run(start + day * DAY);
    if (s.warned) seen.push(`warned:${day}`);
    if (s.deleted) seen.push(`deleted:${day}`);
    assert.deepEqual(s.errors, []);
  }
  assert.deepEqual(seen, ["warned:25", "deleted:30"]);
  assert.deepEqual(w.log, ["alert:1", "purge:kid", "audit:kid"]);
});

test("an old decline already past its date is warned about first, never deleted at once", async () => {
  const w = world([declined("old", NOW - 90 * DAY)]);
  assert.equal((await w.run(NOW)).deleted, 0);
  assert.equal((await w.run(NOW + 3 * DAY)).deleted, 0);
  assert.equal((await w.run(NOW + 4 * DAY)).deleted, 1);
});

test("an undelivered warning stops the deletion and is tried again", async () => {
  for (const sendAlert of [async () => ({delivered: false}), async () => undefined, async () => { throw new Error("smtp"); }]) {
    const w = world([declined("kid", NOW - DAY)], {sendAlert});
    for (let day = 0; day < 10; day += 1) {
      const s = await w.run(NOW + day * DAY);
      assert.equal(s.deleted, 0);
      assert.equal(s.errors.length, 1);
    }
    assert.ok(w.store.has("kid"));
  }
});

test("a restored account is kept, even when it is restored mid-run", async () => {
  const kid = warned("kid", NOW - DAY, NOW - 6 * DAY);
  const restored = {...kid, ...restoredRecord({now: NOW, user: kid})};
  assert.equal(core.declineAction({user: restored, now: NOW}), "none");
  // What adminSetUserStatus leaves behind.
  assert.equal(core.declineAction({user: {...kid, status: "active"}, now: NOW}), "none");
  const w = world([kid], {readUser: async () => restored});
  assert.equal((await w.run(NOW)).deleted, 0);
  assert.deepEqual(w.log, []);
});

test("a second decline after a restore gets its own warning", () => {
  const due = NOW + 2 * DAY;
  const user = declined("kid", due, {declineDeletionWarning: {dueMs: NOW - 60 * DAY, atMs: NOW - 65 * DAY}});
  assert.equal(core.declineAction({user, now: NOW}), "warn");
});

test("everything unclear is left alone", () => {
  const ok = warned("kid", NOW - DAY, NOW - 6 * DAY);
  assert.equal(core.declineAction({user: ok, now: NOW}), "delete");
  for (const user of [
    null, {...ok, role: "teacher"}, {...ok, role: "admin"}, {...ok, role: undefined},
    {...ok, scheduledDeletionAt: null}, {...ok, scheduledDeletionAt: "soon"},
    // An administrator's own suspension, no guardian involved.
    {...ok, guardian: {consentStatus: "granted"}, suspendedReason: "spam"},
  ]) assert.equal(core.declineAction({user, now: NOW}), "none", JSON.stringify(user));
});

test("a guardian who said yes after a no keeps the account", () => {
  const kid = warned("kid", NOW - DAY, NOW - 6 * DAY);
  // The rest of the decline is still there, as an old approval left it.
  const user = {...kid, status: undefined, guardian: {consentStatus: "granted"}};
  assert.equal(user.suspendedReason, "guardian_declined");
  assert.equal(core.declineAction({user, now: NOW}), "none");
});

test("a decline an old new-request overwrote is asked about once, never deleted", async () => {
  for (const consentStatus of ["pending", undefined]) {
    const w = world([declined("kid", NOW - DAY, {status: undefined, guardian: {consentStatus}})]);
    for (let day = 0; day < 10; day += 1) assert.equal((await w.run(NOW + day * DAY)).deleted, 0);
    assert.deepEqual(w.log, ["alert:1"]);
    assert.match(core.warningAlert([w.store.get("kid")], NOW).lines[1], /NOT deleted.*asked again/);
  }
});

test("an admin's change after the warning is told to the team, not dropped", async () => {
  const w = world([declined("kid", NOW + 5 * DAY)]);
  await w.run(NOW);
  w.store.set("kid", {...w.store.get("kid"), status: "deleted", deletedAt: NOW + DAY});
  for (let day = 2; day < 12; day += 1) assert.equal((await w.run(NOW + day * DAY)).deleted, 0);
  assert.deepEqual(w.log, ["alert:1", "alert:1"]);
});

test("an account an admin changed after the decline is asked about, never deleted", async () => {
  const later = NOW - 10 * DAY; // the decline itself is 31 days old
  for (const over of [
    {status: "suspended", suspendedBy: "admin1", suspendedAt: later},
    {status: "deleted", deletedAt: later},
    {status: "deleted"},
  ]) {
    const w = world([declined("kid", NOW - DAY, over)]);
    for (let day = 0; day < 10; day += 1) assert.equal((await w.run(NOW + day * DAY)).deleted, 0);
    assert.deepEqual(w.log, ["alert:1"], "asked once");
    assert.match(core.warningAlert([w.store.get("kid")], NOW).lines[1], /NOT deleted automatically/);
  }
});

test("an account already suspended before the decline, or with no status, is deleted", () => {
  const before = NOW - 60 * DAY;
  for (const over of [
    {status: "suspended", suspendedBy: "admin1", suspendedAt: before},
    {status: "deleted", deletedAt: before},
    {status: undefined},
  ]) assert.equal(core.declineAction({user: warned("kid", NOW - DAY, NOW - 6 * DAY, over), now: NOW}), "delete");
});

test("an account that is gone but not fully cleaned up is audited and reported", async () => {
  const w = world([warned("kid", NOW - DAY, NOW - 6 * DAY)], {
    purge: async () => { throw Object.assign(new Error("purge-incomplete"), {details: {irreversible: true}}); },
  });
  const s = await w.run(NOW);
  assert.equal(s.deleted, 1);
  assert.equal(s.errors.length, 1);
  assert.deepEqual(w.log, ["audit:kid"]);
});

test("one failed deletion does not stop the others, and is not audited as done", async () => {
  const w = world(["a", "b"].map((id) => warned(id, NOW - DAY, NOW - 6 * DAY)));
  const real = [];
  const s = await core.runGuardianDeclineSweep({
    now: NOW,
    listDue: async () => [...w.store.values()],
    readUser: async (uid) => w.store.get(uid),
    saveWarning: async () => {}, sendAlert: async () => ({delivered: true}),
    purge: async (uid) => { if (uid === "a") throw new Error("no"); },
    recordDeleted: async (uid) => { real.push(uid); },
  });
  assert.equal(s.deleted, 1);
  assert.equal(s.errors.length, 1);
  assert.deepEqual(real, ["b"]);
});

test("a run deletes a limited number and leaves the rest for the next one", async () => {
  const many = Array.from({length: core.PAGE_SIZE + 5}, (_, i) => warned(`u${i}`, NOW - DAY, NOW - 6 * DAY));
  const w = world(many);
  const s = await w.run(NOW);
  assert.equal(s.deleted, core.MAX_DELETIONS_PER_RUN);
  assert.equal(s.postponed, many.length - core.MAX_DELETIONS_PER_RUN, "every page is read");
});

test("the warning says how to stop it, when, and names no child", () => {
  const a = core.warningAlert([
    declined("kid", NOW + 5 * DAY, {displayName: "Chanda Mwale", subscriptionExpiry: new Date(NOW + 9 * DAY)}),
    declined("old", NOW - 50 * DAY),
  ], NOW);
  const text = [a.title, ...a.lines].join("\n");
  assert.match(text, /Restore account/);
  assert.match(text, /kid: from 2027-02-05 \(has a paid plan until 2027-02-09\)/);
  assert.match(text, /old: from 2027-02-04/, "an overdue account is given its real earliest date");
  assert.doesNotMatch(text, /Chanda/);
});

test("a missing dependency throws before anything happens", async () => {
  await assert.rejects(() => core.runGuardianDeclineSweep({now: NOW}), /listDue/);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`  ✓ ${name}`); } catch (err) { failed += 1; console.error(`  ✗ ${name}\n    ${err.message}`); }
  }
  console.log(`\nguardian decline deletion: ${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exitCode = 1;
})();
