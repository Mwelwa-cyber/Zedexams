"use strict";

/** An announcement is turned off after its last day in Zambia, never on it. */
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const {turnOffEndedAnnouncements} = require("./endedAnnouncements");

function fakeDb(items, refuse) {
  const docs = items.map(([id, data]) => ({
    id, data: () => data, updateTime: `t-${id}`,
    ref: {update: async (patch, pre) => {
      if (id === refuse) throw new Error("changed meanwhile");
      assert.deepStrictEqual(pre, {lastUpdateTime: `t-${id}`});
      Object.assign(data, patch);
    }},
  }));
  return {collection: (name) => {
    assert.strictEqual(name, "announcements");
    return {where: (f, op, v) => ({get: async () => ({docs: docs.filter((d) => d.data()[f] === v)})})};
  }};
}

(async () => {
  const quiet = console.error;
  console.error = () => {};
  const items = [
    ["yesterday", {active: true, showUntil: "2026-12-23"}],
    ["today", {active: true, showUntil: "2026-12-24"}],
    ["open", {active: true}],
    ["cleared", {active: true, showUntil: null}],
    ["off", {active: false, showUntil: "2026-01-01"}],
    ["justShown", {active: true, showUntil: "2026-12-20"}],
  ];
  // 23:30 in London on the 23rd is already the 24th in Zambia.
  const off = await turnOffEndedAnnouncements({db: fakeDb(items, "justShown"), now: new Date("2026-12-23T23:30:00Z")});
  console.error = quiet;
  assert.strictEqual(off, 1);
  assert.deepStrictEqual(items.map(([, d]) => d.active), [false, true, true, true, false, true]);

  const cron = fs.readFileSync(path.join(__dirname, "reminderCrons.js"), "utf8").split("const archiveOldNotifications")[1];
  assert.match(cron, /turnOffEndedAnnouncements\(\{db\}\)/, "the daily job must run it");
  console.log("ended announcements: ok");
})().catch((err) => { console.error(err); process.exit(1); });
