#!/usr/bin/env node
/**
 * The route-contrast walk's settle rule (scripts/lib/settleByMeasurement.mjs).
 *
 * `npm run contrast:routes` needs a build and a real Chromium, so the CI job
 * that runs it is the only place it executes — and it failed intermittently with
 * "only 8 text pairs measured … the route did not settle" on routes that were
 * fine. The cause was a rule, not a machine: the settle loop returned on two
 * agreeing reads whatever the count, so a lazily loaded route whose chunk was
 * more than ~450 ms late was measured while it was still the 8-pair shell.
 *
 * The decision itself needs no browser. This drives it with a scripted sequence
 * of counts and a fake clock, so a regression is caught by `test:all` rather
 * than by a red pull request one time in three.
 *
 * Plain node, deterministic: no real time passes.
 */
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { settleByMeasurement, SETTLE_POLL_MS, SETTLE_DEADLINE_MS } from './lib/settleByMeasurement.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MIN = 15
const THROW = Symbol('measure throws')

/** A clock the test owns, and a page that reports `counts` one poll at a time (the last repeats). */
function harness(counts) {
  const clock = { t: 0, polls: 0 }
  return {
    clock,
    args: {
      minPairs: MIN,
      sleep: async (ms) => { clock.t += ms },
      now: () => clock.t,
      measureCount: async () => {
        const next = counts[Math.min(clock.polls, counts.length - 1)]
        clock.polls += 1
        if (next === THROW) throw new Error('Execution context was destroyed')
        return next
      },
    },
  }
}

const tests = []
const test = (name, fn) => tests.push([name, fn])

test('a page that is already full returns on its second agreeing read', async () => {
  const { clock, args } = harness([175, 175, 175])
  assert.strictEqual(await settleByMeasurement(args), 175)
  assert.strictEqual(clock.polls, 2)
  assert.strictEqual(clock.t, 2 * SETTLE_POLL_MS)
})

test('THE FLAKE: a plateau below the minimum is a page that is waiting, not a page that is done', async () => {
  // The shell paints at 8 pairs and sits there while the route's chunk loads. Three agreeing reads of 8 used to
  // end the wait (~450 ms); the route was then measured at 8 and reported as "did not settle".
  const { clock, args } = harness([8, 8, 8, 8, 8, 8, 175, 175])
  const result = await settleByMeasurement(args)
  assert.strictEqual(result, 175, 'it waited through the plateau and returned the filled-in page')
  assert.strictEqual(clock.polls, 8)
})

test('however long the plateau, agreement below the minimum never ends the wait early', async () => {
  const { clock, args } = harness([...Array(30).fill(10), 175, 175])
  assert.strictEqual(await settleByMeasurement(args), 175)
  assert.ok(clock.t < SETTLE_DEADLINE_MS, 'and it still finished inside the deadline')
})

test('a page that is still growing keeps being polled', async () => {
  const { clock, args } = harness([10, 40, 90, 175, 175])
  assert.strictEqual(await settleByMeasurement(args), 175)
  assert.strictEqual(clock.polls, 5)
})

test('a route that never fills in is bounded by the deadline and reports what it saw — the caller fails it', async () => {
  const { clock, args } = harness([8])
  const result = await settleByMeasurement(args)
  assert.strictEqual(result, 8, 'the last count, below the minimum, so the caller reports "did not settle"')
  assert.ok(result < MIN)
  assert.strictEqual(clock.t, SETTLE_DEADLINE_MS, 'it stopped at the deadline, not before and not after')
})

test('a navigation mid-measurement is not fatal and not a reading', async () => {
  const { args } = harness([8, THROW, 175, 175])
  assert.strictEqual(await settleByMeasurement(args), 175)
})

test('a read from BEFORE a navigation is not agreement with a read from after it', async () => {
  // 175, then the context is destroyed, then 175 again: those are two different documents. Counting them as
  // "two agreeing reads" would settle on a page that has been measured once.
  const { clock, args } = harness([175, THROW, 175, 175])
  assert.strictEqual(await settleByMeasurement(args), 175)
  assert.strictEqual(clock.polls, 4, 'it needed a fresh pair of reads on the page it landed on')
})

test('a page whose every read fails returns undefined at the deadline instead of throwing', async () => {
  const { clock, args } = harness([THROW])
  assert.strictEqual(await settleByMeasurement(args), undefined)
  assert.strictEqual(clock.t, SETTLE_DEADLINE_MS)
})

test('GUARD: the contrast walk uses this rule, not a private copy of the old one', () => {
  const source = readFileSync(join(ROOT, 'scripts/test-route-contrast.mjs'), 'utf8')
  assert.ok(/from '\.\/lib\/settleByMeasurement\.mjs'/.test(source), 'it imports the shared rule')
  assert.ok(!/function settleByMeasurement\s*\(/.test(source), 'and defines no second one')
  assert.ok(/minPairs:\s*MIN_MEASURED_PAIRS/.test(source), 'with the same floor it later fails a route on')
})

let failed = 0
for (const [name, fn] of tests) {
  try {
    await fn()
    console.log(`  ok  ${name}`)
  } catch (err) {
    failed += 1
    console.error(`  FAIL ${name}\n       ${String(err && err.message).split('\n').join('\n       ')}`)
  }
}
console.log(`\n─── ${tests.length} tests · ${tests.length - failed} passed · ${failed} failed ───`)
if (failed) process.exit(1)
