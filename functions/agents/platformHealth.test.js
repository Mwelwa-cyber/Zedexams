// The AI test on AI agents is a paid message: opening the page must reuse the
// last answer, and only Refresh (or an old or failed answer) may pay again.
const assert = require("node:assert/strict");
const {anthropicStatus} = require("./anthropicStatusCore");

const HOUR = 60 * 60 * 1000;
const fakeDb = (stored) => {
  const db = {stored, writes: 0, doc: (path) => {
    assert.equal(path, "opsMonitorState/anthropicPing");
    return {
      get: async () => ({exists: Boolean(db.stored), data: () => db.stored}),
      set: async (v) => {
        db.stored = v;
        db.writes += 1;
      },
    };
  }};
  return db;
};

(async () => {
  let pings = 0;
  const ping = async () => {
    pings += 1;
    return {ok: true, keyMissing: false, model: "m"};
  };
  const now = 10 * HOUR;

  const db = fakeDb(null);
  assert.equal((await anthropicStatus({fresh: false, ping, db, now})).ok, true);
  assert.equal(pings, 1, "nothing kept yet, so it asks");
  assert.equal(db.stored.checkedAt, now);

  const again = await anthropicStatus({fresh: false, ping, db, now: now + HOUR - 1});
  assert.equal(pings, 1, "opening the page within the hour is free");
  assert.equal(again.checkedAt, now, "and says when it was really tested");

  await anthropicStatus({fresh: true, ping, db, now: now + 1000});
  assert.equal(pings, 2, "Refresh asks again");
  await anthropicStatus({fresh: false, ping, db, now: now + 2 * HOUR});
  assert.equal(pings, 3, "an old answer is asked again");

  const failing = fakeDb({ok: false, error: "busy", checkedAt: now});
  assert.equal((await anthropicStatus({fresh: false, ping, db: failing, now: now + 1})).ok, true);
  assert.equal(pings, 4, "a failure is not kept for an hour");

  const offline = {doc: () => ({get: async () => {
    throw new Error("down");
  }, set: async () => {
    throw new Error("down");
  }})};
  assert.equal((await anthropicStatus({fresh: false, ping, db: offline, now})).ok, true);
  console.log("platformHealth: ok");
})();
