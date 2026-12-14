#!/usr/bin/env node
/* global console, process */
/**
 * Pins the firestore.rules size guard (see firestoreRulesSize.js).
 *
 *   1. The rules as deployed fit under the budget, so CI fails here, on the
 *      pull request, rather than on main at deploy time.
 *   2. Stripping drops only full-line comments: every other line survives,
 *      unchanged and in order.
 *   3. The deploy workflow actually strips before it deploys Firestore.
 */
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {
  RULES_SOURCE_BUDGET_BYTES,
  RULES_SOURCE_LIMIT_BYTES,
  byteLength,
  isCommentLine,
  stripCommentLines,
} from './firestoreRulesSize.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ok ${name}`)
}

const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8')

test('the budget sits below the Firebase limit', () => {
  assert.ok(RULES_SOURCE_BUDGET_BYTES < RULES_SOURCE_LIMIT_BYTES)
})

test('firestore.rules as deployed fits the budget', () => {
  const size = byteLength(stripCommentLines(rules))
  assert.ok(
    size <= RULES_SOURCE_BUDGET_BYTES,
    `firestore.rules is ${size} bytes without comments; the budget is ${RULES_SOURCE_BUDGET_BYTES} and Firebase refuses ${RULES_SOURCE_LIMIT_BYTES}.`,
  )
})

test('only full-line comments are dropped, everything else is kept in order', () => {
  const kept = rules.split('\n').filter((line) => !isCommentLine(line))
  assert.deepEqual(stripCommentLines(rules).split('\n'), kept)
  for (const line of rules.split('\n')) {
    if (isCommentLine(line)) assert.match(line.trim(), /^\/\//)
  }
})

test('a comment after code, and // inside a string, are not touched', () => {
  const src = [
    "    // a whole-line comment",
    "      // indented one",
    "\t// tab-indented one",
    "    allow read: if true; // trailing comment stays",
    "    let p = 'https://example.com/x';",
    "",
  ].join('\n')
  assert.equal(
    stripCommentLines(src),
    ["    allow read: if true; // trailing comment stays", "    let p = 'https://example.com/x';", ''].join('\n'),
  )
})

test('byteLength counts UTF-8 bytes, not characters', () => {
  assert.equal(byteLength('—'), 3)
})

test('deploy-firebase.yml strips the rules before deploying Firestore', () => {
  const wf = readFileSync(new URL('../../.github/workflows/deploy-firebase.yml', import.meta.url), 'utf8')
  const strip = wf.indexOf('node scripts/deploy/stripFirestoreRulesComments.mjs firestore.rules')
  const deploy = wf.indexOf('- name: Deploy to Firebase')
  assert.ok(strip > 0, 'the strip step is missing from deploy-firebase.yml')
  assert.ok(strip < deploy, 'the strip step must run before "Deploy to Firebase"')
})

console.log(`firestoreRulesSize: ${passed} passed`)
process.exit(0)
