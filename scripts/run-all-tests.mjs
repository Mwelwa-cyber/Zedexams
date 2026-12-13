/**
 * Runs the plain-`node` test suite — every `*.test.js` / `test-*.mjs` script.
 *
 * Auto-discovers every `test:*` npm script whose command is a `node`
 * invocation and runs them, aborting on the first failure (the same fail-fast
 * semantics as the old `&&`-chained `test:all`).
 *
 * Why auto-discovery: `test:all` used to be a single ~8 KB line that every
 * test-adding PR appended to, so any two such PRs collided on that one line in
 * package.json and one always had to be re-merged. Now a PR just adds its
 * `test:<name>` script; it's picked up here automatically and never touches a
 * shared line — so two PRs adding different tests no longer conflict.
 *
 * The Vitest scripts (`test:unit*`, `test:coverage`) and the Firebase-emulator
 * suites (`test:*-emulator`) are intentionally excluded: they are not `node`
 * commands, so the `node`-prefix filter skips them with no hand-maintained
 * denylist to drift out of date.
 *
 * Why it runs scripts in PARALLEL and WITHOUT `npm run` (2026-12): this suite
 * sits on the blocking path of every PR (ci.yml) and of BOTH deploy workflows,
 * and it had grown to ~950 scripts run one after another, each through its own
 * `npm run`. Measured on the same tree: 3m33s sequential via npm, 1m36s
 * sequential with the command spawned directly (npm's own start-up was more
 * than half the time), 29s with four at once. Each script is still its own
 * process, so a test cannot see another's state; what they share is the
 * working tree and the network, and every script was already required to be
 * safe to run on its own. Set TEST_ALL_CONCURRENCY=1 to get the old one-at-a-
 * time order back when chasing a suspected interaction between two scripts.
 *
 * Spawning the command directly keeps what `npm run` gave a node script that
 * matters: the repository root as cwd and node_modules/.bin on PATH. Every
 * discovered command starts with `node` (that is the filter above), and no
 * test reads the npm_* variables npm would have added.
 */
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, delimiter } from 'node:path';
import os from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Pick the `test:*` scripts that belong to the plain-node suite: anything whose
 * command starts with `node` (excluding the `test:all` aggregate itself).
 * @param {Record<string,string>} scripts package.json "scripts" map
 * @returns {string[]} script names in definition order
 */
export function discoverTests(scripts = {}) {
  return Object.entries(scripts)
    .filter(([name, cmd]) =>
      name.startsWith('test:') &&
      name !== 'test:all' &&
      /^node\b/.test(String(cmd).trim()))
    .map(([name]) => name);
}

/**
 * How many scripts to run at once: TEST_ALL_CONCURRENCY when it is a positive
 * whole number, otherwise one per available CPU.
 * @param {Record<string,string|undefined>} env
 * @param {number} cpus
 * @returns {number}
 */
export function resolveConcurrency(env = {}, cpus = 1) {
  const raw = String(env.TEST_ALL_CONCURRENCY ?? '').trim();
  if (/^[1-9][0-9]*$/.test(raw)) return Number(raw);
  return Math.max(1, Math.floor(Number(cpus) || 1));
}

/**
 * Run `runOne` over `items` with at most `concurrency` in flight. Fail-fast:
 * once any result is not ok, nothing new starts; scripts already running are
 * allowed to finish so their output is not cut off mid-write.
 * @template T
 * @param {T[]} items
 * @param {number} concurrency
 * @param {(item: T) => Promise<{ok: boolean}>} runOne
 * @param {(item: T, result: {ok: boolean}) => void} [onDone]
 * @returns {Promise<{started: number, failed: Array<{item: T, result: object}>}>}
 */
export async function runPool(items, concurrency, runOne, onDone = () => {}) {
  let next = 0;
  let started = 0;
  const failed = [];
  async function lane() {
    while (failed.length === 0 && next < items.length) {
      const item = items[next++];
      started += 1;
      const result = await runOne(item);
      onDone(item, result);
      if (!result.ok) failed.push({ item, result });
    }
  }
  const lanes = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: lanes }, lane));
  return { started, failed };
}

function runScript(command) {
  const env = { ...process.env };
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  env[pathKey] = [join(ROOT, 'node_modules', '.bin'), env[pathKey]].filter(Boolean).join(delimiter);
  return new Promise((resolve) => {
    const started = Date.now();
    const out = [];
    let settled = false;
    const child = spawn(command, { cwd: ROOT, env, shell: true });
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => out.push(chunk));
    const finish = (status, note) => {
      if (settled) return;
      settled = true;
      resolve({
        ok: status === 0,
        status,
        ms: Date.now() - started,
        output: Buffer.concat(out).toString('utf8') + (note ? `\n${note}\n` : ''),
      });
    };
    child.on('error', (error) => finish(1, error.stack || String(error)));
    child.on('close', (code, signal) => finish(code === null ? 1 : code, signal ? `killed by ${signal}` : null));
  });
}

async function main() {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const tests = discoverTests(pkg.scripts);
  const cpus = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  const concurrency = resolveConcurrency(process.env, cpus);
  console.log(`Running ${tests.length} node test scripts, ${concurrency} at a time...\n`);

  const t0 = Date.now();
  const timings = [];
  const { failed } = await runPool(
    tests,
    concurrency,
    (name) => runScript(pkg.scripts[name]),
    (name, result) => {
      timings.push([result.ms, name]);
      console.log(`▶ ${name} ... ${result.ok ? 'ok' : 'FAILED'}`);
    },
  );

  if (failed.length > 0) {
    for (const { item, result } of failed) {
      console.error(`\n✖ ${item} failed (exit ${result.status}). Its output:\n`);
      process.stderr.write(result.output);
    }
    console.error(`\nStopped after the first failure (${failed.map((f) => f.item).join(', ')}).`);
    process.exit(failed[0].result.status || 1);
  }

  const slowest = timings.sort((a, b) => b[0] - a[0]).slice(0, 5)
    .map(([ms, name]) => `${name} ${(ms / 1000).toFixed(1)}s`).join(', ');
  console.log(`\n✓ All ${tests.length} node test scripts passed in ${((Date.now() - t0) / 1000).toFixed(0)}s.`);
  console.log(`  Slowest: ${slowest}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
