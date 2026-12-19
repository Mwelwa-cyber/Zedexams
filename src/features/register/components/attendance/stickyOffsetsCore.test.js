// node src/features/register/components/attendance/stickyOffsetsCore.test.js
import assert from 'node:assert/strict'
import { stickyHeadTopVar, stickyOffsetVars } from './stickyOffsetsCore.js'

let passed = 0
const t = (name, fn) => { fn(); passed++; console.log('ok -', name) }

t('no measurement yet keeps the class fallbacks', () => {
  assert.deepEqual(stickyOffsetVars(), {})
  assert.deepEqual(stickyOffsetVars({ headerRowHeight: 0, noColWidth: 32, admColWidth: 80 }), {})
  assert.deepEqual(stickyOffsetVars({ headerRowHeight: 32, noColWidth: 0, admColWidth: 80 }), {})
})
t('the designed sizes give the old positions', () => {
  assert.deepEqual(stickyOffsetVars({ headerRowHeight: 32, noColWidth: 32, admColWidth: 80 }), {
    '--reg-head-top': '32px', '--reg-col2-left': '32px', '--reg-col3-left': '112px',
  })
})
t('large text: the second header row moves down with the taller first row', () => {
  const v = stickyOffsetVars({ headerRowHeight: 51.6, noColWidth: 40, admColWidth: 96 })
  assert.equal(v['--reg-head-top'], '52px')
})
t('a wide admission number pushes the Learner column right', () => {
  const v = stickyOffsetVars({ headerRowHeight: 32, noColWidth: 32, admColWidth: 140 })
  assert.equal(v['--reg-col2-left'], '32px')
  assert.equal(v['--reg-col3-left'], '172px')
})
t('the week grid measures only the header row', () => {
  assert.deepEqual(stickyHeadTopVar(), {})
  assert.deepEqual(stickyHeadTopVar(0), {})
  assert.deepEqual(stickyHeadTopVar(37.4), { '--reg-head-top': '37px' })
})

console.log(`\n${passed} passed`)
