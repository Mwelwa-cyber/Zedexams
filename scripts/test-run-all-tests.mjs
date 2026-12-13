/**
 * Guards the auto-discovery in scripts/run-all-tests.mjs — the engine behind
 * `test:all`. Run: npm run test:run-all-tests  (also auto-discovered by test:all)
 *
 * Pure-Node, no network. Imports only the discovery helper (never runs the full
 * suite), so it is safe for the runner to include this script in its own list.
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { discoverTests, resolveConcurrency, runPool } from './run-all-tests.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const found = discoverTests(scripts);

// Representative node-based tests are included.
for (const name of ['test:sanitize', 'test:schema', 'test:importer']) {
  assert.ok(found.includes(name), `expected ${name} to be discovered`);
}

// The non-node suites (Vitest + emulators) and the aggregate itself are excluded.
for (const name of [
  'test:all',
  'test:unit',
  'test:unit:watch',
  'test:coverage',
  'test:rules-emulator',
  'test:storage-rules-emulator',
]) {
  assert.ok(!found.includes(name), `expected ${name} to be excluded`);
}

// Everything discovered exists and really is a `node` command.
for (const name of found) {
  assert.ok(scripts[name], `${name} should exist in scripts`);
  assert.match(scripts[name].trim(), /^node\b/, `${name} should be a node command`);
}

// No node-based test:* is left behind — discovery == the full node-test set.
const expected = Object.entries(scripts)
  .filter(([n, c]) => n.startsWith('test:') && n !== 'test:all' && /^node\b/.test(c.trim()))
  .map(([n]) => n);
assert.deepStrictEqual(new Set(found), new Set(expected), 'discovery should cover every node test');

// The runner dogfoods itself.
assert.ok(found.includes('test:run-all-tests'), 'the meta-test should be self-discovered');

// Concurrency: an explicit positive TEST_ALL_CONCURRENCY wins, anything else
// falls back to one script per CPU, and the answer is never below one.
assert.strictEqual(resolveConcurrency({ TEST_ALL_CONCURRENCY: '1' }, 8), 1);
assert.strictEqual(resolveConcurrency({ TEST_ALL_CONCURRENCY: ' 3 ' }, 8), 3);
assert.strictEqual(resolveConcurrency({}, 4), 4);
for (const bad of ['0', '-2', 'two', '1.5', '']) {
  assert.strictEqual(resolveConcurrency({ TEST_ALL_CONCURRENCY: bad }, 2), 2, `"${bad}" should fall back to the CPU count`);
}
assert.strictEqual(resolveConcurrency({}, 0), 1);

// The pool runs everything, never more than `concurrency` at once.
{
  let inFlight = 0;
  let peak = 0;
  const seen = [];
  const { started, failed } = await runPool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 5 * (n % 3)));
    inFlight -= 1;
    return { ok: true };
  }, (n) => seen.push(n));
  assert.strictEqual(started, 7);
  assert.strictEqual(failed.length, 0);
  assert.strictEqual(peak, 3, 'at most three in flight');
  assert.deepStrictEqual([...seen].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7], 'every item reported once');
}

// Fail-fast: after a failure nothing new starts, and the failure is returned.
{
  const ran = [];
  const { started, failed } = await runPool(['a', 'bad', 'c', 'd', 'e'], 1, async (x) => {
    ran.push(x);
    return { ok: x !== 'bad', status: x === 'bad' ? 2 : 0 };
  });
  assert.deepStrictEqual(ran, ['a', 'bad'], 'nothing starts after the first failure');
  assert.strictEqual(started, 2);
  assert.deepStrictEqual(failed.map((f) => f.item), ['bad']);
  assert.strictEqual(failed[0].result.status, 2);
}

console.log(`test:run-all-tests OK — ${found.length} node test scripts discovered`);
