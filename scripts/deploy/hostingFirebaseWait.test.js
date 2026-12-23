/**
 * The site must not go live ahead of the Firebase deploy it depends on, and
 * must not be left behind by one that was merely replaced by a newer run.
 *
 *   node scripts/deploy/hostingFirebaseWait.test.js
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import * as yaml from 'js-yaml'
import { FIREBASE_PATHS, FULL_MANUAL_TITLE, deploysEverything, judgeRuns } from './hostingFirebaseWait.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1; console.log(`  ✓ ${name}`) }

// Commits are a line: '1' is oldest. Waiting for '5' means any run at 5 or later.
const covers = (sha) => Number(sha) >= 5
const run = (n, sha, status, conclusion = null, extra = {}) => (
  { id: 1000 + n, run_number: n, head_sha: String(sha), event: 'push', status, conclusion, ...extra })
const act = (...runs) => judgeRuns(runs, covers).action

test('an older run says nothing about a newer commit', () => {
  assert.equal(act(run(1, 4, 'completed', 'success')), 'wait')
  assert.equal(act(run(1, 4, 'completed', 'failure')), 'wait')
})
test('no run yet is a wait, not a pass', () => {
  assert.equal(act(), 'wait')
  assert.equal(judgeRuns(null, covers).action, 'wait')
})
test('a success at the commit or after it is a go', () => {
  assert.equal(act(run(1, 5, 'completed', 'success')), 'go')
  assert.equal(act(run(1, 5, 'completed', 'cancelled'), run(2, 6, 'completed', 'success')), 'go')
})
test('a dropped run is replaced by the newer one still going', () => {
  assert.equal(act(run(1, 5, 'completed', 'cancelled'), run(2, 6, 'queued')), 'wait')
  assert.equal(act(run(1, 5, 'completed', 'cancelled')), 'dropped')
})
test('a failure stops the deploy, unless a newer run is still going', () => {
  assert.equal(act(run(1, 5, 'completed', 'failure')), 'fail')
  assert.equal(act(run(2, 6, 'completed', 'failure'), run(1, 5, 'completed', 'cancelled')), 'fail')
  assert.equal(act(run(1, 5, 'completed', 'failure'), run(2, 7, 'in_progress')), 'wait')
})
test('a later failure does not undo a success that already covers the commit', () => {
  assert.equal(act(run(1, 5, 'completed', 'success'), run(2, 6, 'completed', 'failure')), 'go')
})
test('a manual run counts only when it deployed everything', () => {
  const manual = (title) => run(3, 6, 'completed', 'success', { event: 'workflow_dispatch', display_title: title })
  assert.equal(act(manual(FULL_MANUAL_TITLE)), 'go')
  assert.equal(act(manual('Deploy Firebase (manual, target storage)')), 'wait')
  assert.equal(act(manual('Deploy Firebase')), 'wait')
  assert.equal(deploysEverything({ event: 'schedule' }), false)
})

/* ── the two workflows ── */
const text = (name) => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8')
const hosting = yaml.load(text('deploy-hosting.yml'))
const firebase = yaml.load(text('deploy-firebase.yml'))

/** GitHub's rule for an ordered `paths` list: the last pattern that matches wins. */
const matches = (pattern, file) => new RegExp(`^${pattern
  .replace(/[.+^$()|[\]\\]/g, '\\$&')
  .replace(/\*\*\/|\*\*|\*/g, (m) => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' }[m]))}$`).test(file)
const triggersOn = (patterns, file) => patterns.reduce((on, pattern) => (
  pattern.startsWith('!')
    ? (matches(pattern.slice(1), file) ? false : on)
    : (matches(pattern, file) ? true : on)), false)

test('every path Hosting waits for starts a Firebase deploy', () => {
  for (const path of FIREBASE_PATHS) {
    const file = path === 'functions' ? 'functions/index.js' : path
    assert.ok(triggersOn(firebase.on.push.paths, file), `${path} would be waited for and never deployed`)
  }
})
test('rules shared with the browser rebuild the site; server-only code does not', () => {
  const { paths } = hosting.on.push
  assert.ok(!hosting.on.push['paths-ignore'], 'paths-ignore cannot re-include functions/shared')
  for (const file of ['src/main.jsx', 'package.json', 'firebase.json', 'functions/shared/assessment/index.js', 'functions/shared/paperQuiz/examSpec.js']) {
    assert.ok(triggersOn(paths, file), `${file} should start a Hosting deploy`)
  }
  for (const file of ['functions/index.js', 'functions/dailyQuiz/dailyQuizCore.js', 'firestore.rules', 'firestore.indexes.json', 'storage.rules', 'README.md', 'docs/a/b.md', 'functions/shared/README.md', '.github/workflows/deploy-firebase.yml']) {
    assert.ok(!triggersOn(paths, file), `${file} should not start a Hosting deploy`)
  }
})
test('nothing under functions/ reaches the browser except the shared package', () => {
  const list = execFileSync('git', ['grep', '-lE', "(from|import\\()\\s*['\"](\\.\\./)+functions/", '--', 'src'],
    { encoding: 'utf8', cwd: new URL('../../', import.meta.url) }).trim().split('\n')
  for (const file of list.filter((f) => !/\.(test|spec)\.jsx?$/.test(f))) {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')
    for (const [, target] of source.matchAll(/(?:from|import\()\s*['"](?:\.\.\/)+(functions\/[^'"]+)['"]/g)) {
      assert.ok(target.startsWith('functions/shared/'), `${file} ships ${target}, which would not rebuild the site`)
    }
  }
})
test('the manual full run carries the title the wait looks for', () => {
  const name = firebase['run-name']
  assert.ok(name.includes("format('Deploy Firebase (manual, target {0})', inputs.target)"))
  assert.equal(FULL_MANUAL_TITLE, 'Deploy Firebase (manual, target all)')
})
test('Hosting measures from its own last success, on every kind of run', () => {
  const steps = hosting.jobs.deploy.steps
  const detect = steps.find((s) => s.id === 'firebase_changes')
  assert.match(detect.run, /deploy-hosting\.yml\/runs\?branch=main&status=success/)
  assert.ok(!/github\.event\.before/.test(detect.run), 'one push is not everything that is about to ship')
  assert.ok(!/event_name/.test(detect.run), 'a manual run ships the same code')
  assert.equal(hosting.on.workflow_dispatch.inputs.skip_firebase_wait.default, false)
})

console.log(`hostingFirebaseWait: ${passed} tests passed`)
