/**
 * Crash-report page log: masking rules + native wiring.
 *
 * 1. crashPagePath must never let an identifier through — quiz ids, share
 *    tokens, request ids, emails — because the line ends up in a Crashlytics
 *    report. Behavioural checks on the pure function.
 * 2. The Java plugin, its registration and the JS caller must agree on the
 *    plugin name. No required CI job compiles the Android project, so a
 *    mismatch would be silent on the web and on the device alike — text checks,
 *    in the same spirit as test-android-downloads.mjs.
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { crashPagePath } from '../src/utils/crashPageLog.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`✓ ${name}`)
}

console.log('crash page log')

test('plain routes pass through unchanged', () => {
  assert.equal(crashPagePath('/'), '/')
  assert.equal(crashPagePath(''), '/')
  assert.equal(crashPagePath('/dashboard'), '/dashboard')
  assert.equal(crashPagePath('/teacher/assessment-papers/new'), '/teacher/assessment-papers/new')
  assert.equal(crashPagePath('/topics/7/mathematics/fractions'), '/topics/7/mathematics/fractions')
})

test('identifiers are masked', () => {
  assert.equal(crashPagePath('/quiz/aB3xY9kLmN0pQr/edit'), '/quiz/:id/edit')
  assert.equal(crashPagePath('/results/Zk81JdQe92mT'), '/results/:id')
  assert.equal(crashPagePath('/parent/4f9c2e7a1b8d4e6f9a0c3b5d7e1f2a4c'), '/parent/:id')
  assert.equal(crashPagePath('/for-guardians/request/req_123abc'), '/for-guardians/request/:id')
  assert.equal(crashPagePath('/exam-results/123456789'), '/exam-results/:id')
})

test('anything unusual in a segment is masked, emails included', () => {
  assert.equal(crashPagePath('/u/someone@example.com'), '/u/:id')
  assert.equal(crashPagePath('/Notes/Fractions'), '/:id/:id')
  assert.equal(crashPagePath('/x/' + 'a'.repeat(41)), '/x/:id')
})

test('query strings and hashes never reach the log', () => {
  assert.equal(crashPagePath('/guardian-unlock?t=secret-token'), '/guardian-unlock')
  assert.equal(crashPagePath('/papers#section-2'), '/papers')
})

test('output is capped', () => {
  assert.ok(crashPagePath('/' + Array(100).fill('abcdefgh').join('/')).length <= 200)
})

test('the native plugin, its registration and the JS caller agree', () => {
  const plugin = read('android/app/src/main/java/com/zedexams/android/CrashLogPlugin.java')
  const activity = read('android/app/src/main/java/com/zedexams/android/MainActivity.java')
  const js = read('src/utils/crashPageLog.js')
  const app = read('src/app/App.jsx')
  assert.match(plugin, /@CapacitorPlugin\(\s*name\s*=\s*"ZedCrashLog"/)
  assert.match(plugin, /public void log\(PluginCall call\)/)
  assert.match(plugin, /FirebaseCrashlytics\.getInstance\(\)\.log\(/)
  assert.match(plugin, /call\.resolve\(\)/, 'the plugin must always resolve')
  assert.match(activity, /registerPlugin\(CrashLogPlugin\.class\)/)
  assert.match(js, /nativePlugin\('ZedCrashLog'\)/)
  assert.match(js, /log\(\{\s*message:/)
  assert.match(app, /<CrashPageLogger \/>/)
})

test('it stays a crash log, not analytics or a user identifier', () => {
  const plugin = read('android/app/src/main/java/com/zedexams/android/CrashLogPlugin.java')
  const gradle = read('android/app/build.gradle')
  assert.doesNotMatch(plugin, /setUserId|setCustomKey/, 'no user identifier in crash reports')
  assert.doesNotMatch(gradle, /firebase-analytics/, 'Analytics is not added (privacy policy: opt-in only)')
})

console.log(`\n${passed} passed`)
