import assert from 'node:assert/strict'
import {
  parseReminderKey, flattenPlanReminderLog, countByStatus, resultLabel, personName,
} from './planReminderLog.js'

let passed = 0
const ok = (name, cond) => { assert.ok(cond, name); passed += 1 }
const ts = (ms) => ({ toMillis: () => ms })

ok('parses a learner key', JSON.stringify(parseReminderKey('learner_20261217_d3')) ===
  JSON.stringify({ audience: 'learner', planEnds: '2026-12-17', step: 'd3' }))
ok('rejects a bad key', parseReminderKey('learner_2026_d3') === null && parseReminderKey(null) === null)

const rows = flattenPlanReminderLog([
  { id: 'kid', data: {
    displayName: 'Chanda Mwale',
    planEndingReminderLog: { learner_20261217_d3: { status: 'sent', to: 'parent', at: ts(3000) } },
  } },
  { id: 't1', data: {
    firstName: 'Mary', lastName: 'Banda',
    planEndingReminderLog: {
      teacher_20261215_d1: { status: 'failed', to: 'self', code: '550', at: ts(5000) },
      teacher_20261215_d3: { status: 'skipped', to: 'self', reason: 'emails_off', at: ts(1000) },
    },
  } },
  { id: 'old', data: { planEndingRemindersSent: { learner_20261216_d0: ts(4000) } } },
  { id: 'junk', data: { planEndingReminderLog: { nonsense: { status: 'sent' } } } },
])

ok('one row per reminder, bad keys dropped', rows.length === 4)
ok('newest first', rows.map((r) => r.atMs).join(',') === '5000,4000,3000,1000')
ok('parent-routed row says parent', rows.find((r) => r.uid === 'kid').to === 'parent')
ok('sent-only stamp still shows as sent', rows.find((r) => r.uid === 'old').status === 'sent')
ok('name from first + last', rows.find((r) => r.uid === 't1').name === 'Mary Banda')
ok('no name → placeholder', personName({}) === 'Unnamed account')
ok('step label', rows[0].stepLabel === '1 day before')
ok('failed label is words, never a mail code', resultLabel(rows[0]) === 'Failed: the email did not go out')
ok('skipped label explains why', resultLabel(rows[3]) === 'Not sent: emails turned off')
ok('no-email label', resultLabel({ status: 'skipped', reason: 'no_email' }) === 'Not sent: no email address')
ok('counts', JSON.stringify(countByStatus(rows)) === JSON.stringify({ all: 4, sent: 2, failed: 1, skipped: 1 }))
ok('empty input', flattenPlanReminderLog(undefined).length === 0)

console.log(`planReminderLog: ${passed} passed`)
