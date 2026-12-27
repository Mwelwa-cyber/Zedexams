/** Run: node functions/monitoring/backupKeyAlert.test.js */
const assert = require("node:assert/strict");
const {ALERT_EVERY_MS, decideBackupAlert, sendBackupKeyAlert} = require("./backupKeyAlert");

const T = 1_800_000_000_000;

assert.equal(decideBackupAlert(null, T), null, "never used: silence");
const first = decideBackupAlert({reason: "billing", lastServedAt: T - 1}, T);
assert.equal(first.kind, "using_backup");
assert.equal(first.severity, "warning");
assert.match(first.lines[0], /credit/);

const alerted = {reason: "billing", lastServedAt: T + 5, alertedAt: T, alertedKind: "using_backup"};
assert.equal(decideBackupAlert(alerted, T + 10), null, "one alert per spell");
assert.equal(decideBackupAlert(alerted, T + ALERT_EVERY_MS).kind, "using_backup", "again if it goes on");
assert.equal(decideBackupAlert({...alerted, lastServedAt: T - 1}, T + 10 * ALERT_EVERY_MS), null, "over: silence");

const worse = decideBackupAlert({...alerted, lastFailedAt: T + 9}, T + 10);
assert.equal(worse.kind, "both_failed", "getting worse does not wait");
assert.equal(worse.severity, "critical");
assert.equal(decideBackupAlert({...alerted, lastFailedAt: T + 9, alertedKind: "both_failed"}, T + 10), null);

(async () => {
  const doc = {data: {reason: "key_rejected", lastServedAt: T - 1}};
  const db = {doc: (p) => {
    assert.equal(p, "opsMonitorState/anthropicBackup");
    return {
      get: async () => ({exists: true, data: () => doc.data}),
      set: async (v, o) => {
        assert.deepEqual(o, {merge: true});
        doc.data = {...doc.data, ...v};
      },
    };
  }};
  const sent = [];
  const sendOpsAlert = async (a) => sent.push(a);
  assert.equal(await sendBackupKeyAlert({db, now: T, sendOpsAlert}), "using_backup");
  assert.equal(await sendBackupKeyAlert({db, now: T + 1, sendOpsAlert}), null);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].title, "ZedExams is using the backup Claude account");
  console.log("backupKeyAlert: ok");
})();
