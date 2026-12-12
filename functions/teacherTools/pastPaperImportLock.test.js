'use strict';

// One past-paper import per paper at a time — the lease rules, the claim and
// release against a fake transactional Firestore, and the callable's wiring.
//
// Run: node functions/teacherTools/pastPaperImportLock.test.js
// Plain node: neither module under test loads firebase-functions, and the
// database is handed in, so this runs where CI parks functions/node_modules.

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {
  IMPORT_LEASE_MS,
  IMPORT_LOCK_COLLECTION,
  IMPORT_ALREADY_RUNNING,
  decideImportLease,
  buildLease,
  mayRelease,
  alreadyRunningMessage,
} = require('./pastPaperImportLockCore');
const {claimImportLease, releaseImportLease} = require('./pastPaperImportLock');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** A Firestore stand-in with just enough of a transaction for the lease. */
function fakeDb({failTransactions = false} = {}) {
  const store = new Map();
  return {
    store,
    collection: (c) => ({doc: (id) => ({path: `${c}/${id}`})}),
    runTransaction: async (fn) => {
      if (failTransactions) throw new Error('firestore unavailable');
      const writes = [];
      const tx = {
        get: async (ref) => {
          const v = store.get(ref.path);
          return {exists: v !== undefined, data: () => v};
        },
        set: (ref, v) => writes.push(() => store.set(ref.path, v)),
        delete: (ref) => writes.push(() => store.delete(ref.path)),
      };
      const result = await fn(tx);
      writes.forEach((w) => w());
      return result;
    },
  };
}

const T0 = 1_800_000_000_000;
let ids = 0;
const newId = () => `lease-${++ids}`;

// ── the rules ───────────────────────────────────────────────────────────────

test('a lease names no user, so it holds no personal data', () => {
  assert.deepEqual(Object.keys(buildLease({leaseId: 'x', now: T0})).sort(), ['expiresAtMs', 'leaseId', 'startedAtMs'])
});

test('a paper with no lease is claimed', () => {
  assert.deepEqual(decideImportLease({existing: null, now: T0}), {action: 'claim'});
});

test('a live lease refuses a second import, and says when the first started', () => {
  const existing = buildLease({leaseId: 'x', now: T0});
  assert.deepEqual(decideImportLease({existing, now: T0 + 60_000}), {action: 'refuse', startedAtMs: T0});
});

test('an expired lease never blocks: a crashed import frees its paper by itself', () => {
  const existing = buildLease({leaseId: 'x', now: T0});
  assert.equal(decideImportLease({existing, now: T0 + IMPORT_LEASE_MS}).action, 'claim');
  assert.equal(decideImportLease({existing, now: T0 + IMPORT_LEASE_MS - 1}).action, 'refuse');
});

test('an unreadable lease record cannot lock a paper for good', () => {
  assert.equal(decideImportLease({existing: {leaseId: 'x'}, now: T0}).action, 'claim');
  assert.equal(decideImportLease({existing: {expiresAtMs: 'soon'}, now: T0}).action, 'claim');
  assert.equal(decideImportLease({existing: {expiresAtMs: null}, now: T0}).action, 'claim');
  // A live lease with no start time still refuses, and reports the start as unknown.
  assert.deepEqual(decideImportLease({existing: {expiresAtMs: T0 + 1}, now: T0}), {action: 'refuse', startedAtMs: null});
});

test('only the run that holds the lease may release it', () => {
  const existing = buildLease({leaseId: 'mine', now: T0});
  assert.equal(mayRelease({existing, leaseId: 'mine'}), true);
  assert.equal(mayRelease({existing, leaseId: 'theirs'}), false);
  assert.equal(mayRelease({existing: null, leaseId: 'mine'}), false);
  assert.equal(mayRelease({existing, leaseId: undefined}), false);
});

test('the refusal tells the admin how long ago the running import started', () => {
  assert.match(alreadyRunningMessage({startedAtMs: T0, now: T0 + 20_000}), /started less than a minute ago/);
  assert.match(alreadyRunningMessage({startedAtMs: T0, now: T0 + 60_000}), /started 1 minute ago/);
  assert.match(alreadyRunningMessage({startedAtMs: T0, now: T0 + 3 * 60_000 + 5_000}), /started 3 minutes ago/);
  assert.match(alreadyRunningMessage({startedAtMs: null, now: T0}), /^An import is already running for this paper\. /);
  assert.match(alreadyRunningMessage({startedAtMs: T0, now: T0}), /refresh the page to see the questions/);
});

test('the lease outlasts the import function, and not by much', () => {
  // A run cannot outlive its function, so a lease longer than the timeout
  // frees a killed import's paper — and only a little longer, or a crash
  // would lock the paper for no reason.
  const src = readFileSync(join(__dirname, 'pastPaperImport.js'), 'utf8');
  const factory = src.slice(src.indexOf('function createImportPastPaperQuestions'));
  const m = factory.match(/timeoutSeconds:\s*(\d+)/);
  assert.ok(m, 'could not read timeoutSeconds from createImportPastPaperQuestions');
  const timeoutMs = Number(m[1]) * 1000;
  assert.ok(IMPORT_LEASE_MS > timeoutMs, `lease ${IMPORT_LEASE_MS}ms must outlast the ${timeoutMs}ms timeout`);
  assert.ok(IMPORT_LEASE_MS <= timeoutMs + 5 * 60_000, 'lease is far longer than the function can run');
});

// ── claim and release ──────────────────────────────────────────────────────

test('two imports of one paper: the first runs, the second is refused', async () => {
  const db = fakeDb();
  const first = await claimImportLease({paperId: 'p1', db, now: () => T0, newId});
  assert.equal(first.ok, true);
  assert.ok(db.store.has(`${IMPORT_LOCK_COLLECTION}/p1`));
  const second = await claimImportLease({paperId: 'p1', db, now: () => T0 + 5_000, newId});
  assert.deepEqual(second, {ok: false, startedAtMs: T0});
});

test('a different paper is not blocked', async () => {
  const db = fakeDb();
  await claimImportLease({paperId: 'p1', db, now: () => T0, newId});
  const other = await claimImportLease({paperId: 'p2', db, now: () => T0, newId});
  assert.equal(other.ok, true);
});

test('releasing frees the paper, so a deliberate re-import afterwards runs', async () => {
  const db = fakeDb();
  const first = await claimImportLease({paperId: 'p1', db, now: () => T0, newId});
  await releaseImportLease({paperId: 'p1', leaseId: first.leaseId, db});
  assert.equal(db.store.has(`${IMPORT_LOCK_COLLECTION}/p1`), false);
  const again = await claimImportLease({paperId: 'p1', db, now: () => T0 + 1_000, newId});
  assert.equal(again.ok, true);
});

test('a run whose lease expired and was taken over cannot free the new holder', async () => {
  const db = fakeDb();
  const stale = await claimImportLease({paperId: 'p1', db, now: () => T0, newId});
  const fresh = await claimImportLease({paperId: 'p1', db, now: () => T0 + IMPORT_LEASE_MS, newId});
  assert.equal(fresh.ok, true);
  await releaseImportLease({paperId: 'p1', leaseId: stale.leaseId, db});
  assert.equal(db.store.get(`${IMPORT_LOCK_COLLECTION}/p1`).leaseId, fresh.leaseId);
});

test('a failed release is swallowed: it must never replace the import result', async () => {
  const warn = console.warn;
  let warned = false;
  console.warn = () => { warned = true; };
  try {
    await releaseImportLease({paperId: 'p1', leaseId: 'x', db: fakeDb({failTransactions: true})});
  } finally {
    console.warn = warn;
  }
  assert.equal(warned, true);
});

// ── the callable's wiring (text: it loads firebase-functions) ──────────────

test('the callable claims before running, releases in finally, and refuses with the code', () => {
  const src = readFileSync(join(__dirname, 'pastPaperImport.js'), 'utf8');
  const handler = src.slice(src.indexOf('function createImportPastPaperQuestions'));
  const cover = handler.indexOf('return runPaperCoverRead(');
  const claim = handler.indexOf('await claimImportLease(');
  const refuse = handler.indexOf('code: IMPORT_ALREADY_RUNNING');
  const tryAt = handler.indexOf('try {', claim);
  const run = handler.indexOf('runPastPaperImport(', claim);
  const fin = handler.indexOf('} finally {', run);
  const release = handler.indexOf('await releaseImportLease(', fin);
  assert.ok(cover > 0 && claim > cover, 'the cover-only read must return before any lease is claimed');
  assert.ok(refuse > claim && refuse < tryAt, 'a refused claim must throw before the import runs');
  assert.ok(tryAt > claim && run > tryAt, 'the import must run inside the try that follows the claim');
  assert.ok(fin > run && release > fin, 'the lease must be released in the finally');
  assert.equal(IMPORT_ALREADY_RUNNING, 'IMPORT_ALREADY_RUNNING');
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`  ok  ${name}`);
    } catch (err) {
      failed += 1;
      console.error(`  FAIL ${name}\n       ${String(err && err.message).split('\n').join('\n       ')}`);
    }
  }
  console.log(`\n─── ${tests.length} tests · ${tests.length - failed} passed · ${failed} failed ───`);
  if (failed) process.exit(1);
})();
