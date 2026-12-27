// Run: npm run test:notes-seed-sync  (also via npm run test:all)
//
// The notes auto-import: when the deployed notes bundle differs from the one
// last imported, the app imports it by itself, so the end quizzes work
// without anyone pressing "Import Grade-7 set".

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  SYNC_LOCK_MS, SYNC_RECHECK_MS, SYNC_RETRY_MS,
  fingerprintText, seedSyncDecision, seedSyncResultFields, seedSyncStatusLine,
} from './seedSyncCore.js'

let pass = 0
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { console.error(`  XX  ${name} — ${err.message}`); process.exitCode = 1 }
}

const NOW = Date.UTC(2026, 11, 15, 9, 0, 0)

test('the fingerprint is stable and changes with the bundle', () => {
  const a = fingerprintText('{"notes":[1,2]}')
  assert.equal(a, fingerprintText('{"notes":[1,2]}'))
  assert.notEqual(a, fingerprintText('{"notes":[1,3]}'))
  assert.match(a, /^[0-9a-f]{8}-\d+$/)
  assert.equal(fingerprintText(null), fingerprintText(''))
})

test('nothing imported yet: run', () => {
  assert.equal(seedSyncDecision(null, 'fp1', NOW), 'run')
  assert.equal(seedSyncDecision({}, 'fp1', NOW), 'run')
})

test('a new bundle runs; the same bundle imported recently is skipped', () => {
  const marker = { fingerprint: 'fp1', importedAt: NOW - 60_000 }
  assert.equal(seedSyncDecision(marker, 'fp2', NOW), 'run')
  assert.equal(seedSyncDecision(marker, 'fp1', NOW), 'skip')
})

test('the same bundle is re-checked weekly, to repair quiz links', () => {
  const marker = { fingerprint: 'fp1', importedAt: NOW - SYNC_RECHECK_MS - 1 }
  assert.equal(seedSyncDecision(marker, 'fp1', NOW), 'run')
})

test('another run holding the claim locks; a stale claim does not', () => {
  assert.equal(seedSyncDecision({ runningSince: NOW - 1000 }, 'fp1', NOW), 'locked')
  assert.equal(seedSyncDecision({ runningSince: NOW - SYNC_LOCK_MS - 1 }, 'fp1', NOW), 'run')
})

test('a failed bundle waits before trying again', () => {
  const marker = { failedFingerprint: 'fp2', failedAt: NOW - 1000, fingerprint: 'fp1', importedAt: NOW - 1000 }
  assert.equal(seedSyncDecision(marker, 'fp2', NOW), 'skip')
  assert.equal(seedSyncDecision({ ...marker, failedAt: NOW - SYNC_RETRY_MS - 1 }, 'fp2', NOW), 'run')
})

test('a clean run stores the fingerprint and clears the failure', () => {
  const f = seedSyncResultFields('fp1', { created: 2, quizzes: 3, failed: 0 }, NOW, { auto: true })
  assert.equal(f.fingerprint, 'fp1')
  assert.equal(f.importedAt, NOW)
  assert.equal(f.failedFingerprint, null)
  assert.equal(f.runningSince, null)
  assert.equal(f.lastRunAuto, true)
  assert.deepEqual(f.lastSummary, { created: 2, updated: 0, published: 0, quizzes: 3, repaired: 0, replaced: 0, failed: 0, filled: 0, emptyOff: 0 })
  assert.equal(seedSyncDecision(f, 'fp1', NOW + 1000), 'skip')
})

test('a run with a failed note keeps the old fingerprint, so it is tried again', () => {
  const f = seedSyncResultFields('fp2', { updated: 1, failed: 2 }, NOW)
  assert.equal('fingerprint' in f, false)
  assert.equal(f.failedFingerprint, 'fp2')
  assert.match(f.lastError, /2 note\(s\) failed/)
  const thrown = seedSyncResultFields('fp2', { error: 'offline' }, NOW, { auto: false })
  assert.equal(thrown.lastError, 'offline')
  assert.equal(thrown.lastRunAuto, false)
})

test('a bundle the live notes have moved past is never imported again by itself', () => {
  const marker = { fingerprint: 'fp3', importedAt: NOW - SYNC_RECHECK_MS - 1, seen: ['fp1', 'fp2', 'fp3'] }
  assert.equal(seedSyncDecision(marker, 'fp2', NOW), 'older')
  assert.equal(seedSyncDecision(marker, 'fp3', NOW), 'run') // the weekly check of the current one
  assert.equal(seedSyncDecision(marker, 'fp4', NOW), 'run') // a new one
  // A newer bundle that only partly landed: the last good one is old too.
  const half = { ...marker, failedFingerprint: 'fp4', failedAt: NOW - SYNC_RETRY_MS - 1, seen: ['fp1', 'fp2', 'fp3', 'fp4'] }
  assert.equal(seedSyncDecision(half, 'fp3', NOW), 'older')
  assert.equal(seedSyncDecision(half, 'fp4', NOW), 'run')
})

test('the admin panel line says what the last run did', () => {
  assert.equal(seedSyncStatusLine(null), null)
  const ok = seedSyncStatusLine(seedSyncResultFields('fp1', { created: 1, updated: 2, quizzes: 1 }, NOW))
  assert.match(ok, /ran by itself/)
  assert.match(ok, /3 notes brought up to date, 1 quiz made/)
  const repaired = seedSyncStatusLine(seedSyncResultFields('fp1', { updated: 1, filled: 1, emptyOff: 2 }, NOW))
  assert.match(repaired, /1 empty quiz given questions, 2 empty extra copies unpublished\.$/)
  const same = seedSyncStatusLine(seedSyncResultFields('fp1', {}, NOW, { auto: false }))
  assert.match(same, /from this button.*everything was already up to date/)
  const bad = seedSyncStatusLine(seedSyncResultFields('fp1', { error: 'offline' }, NOW))
  assert.match(bad, /had a problem: offline/)
})

test('every marker write but the deleted list carries the stamp the rules ask for', () => {
  const src = readFileSync(new URL('./seedAutoSync.js', import.meta.url), 'utf8')
  const writes = src.match(/(?:setDoc|tx\.set)\(markerRef\(\),[\s\S]*?\{ merge: true \}\)/g)
  assert.equal(writes.length, 3)
  for (const w of writes) assert.ok(/deletedSeedKeys/.test(w) || /writtenAt: serverTimestamp\(\)/.test(w), w)
})

console.log(`\nseedSyncCore: ${pass} passed`)
