// Run: node src/features/sba/lib/planMarks.test.js
import assert from 'node:assert/strict'
import { planKey, readPlanMarks, rememberPlanMarks } from './planMarks.js'

const box = new Map()
const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }
const mine = { [planKey('english', 'F2')]: { 'F2-1': 20 }, [planKey('english', 'F3')]: { 'F3-1': 5 } }

assert.deepEqual(readPlanMarks('u1', storage), {}, 'nothing kept yet')
rememberPlanMarks('u1', mine, storage)
assert.deepEqual(readPlanMarks('u1', storage), mine, 'each subject and Form comes back')
assert.deepEqual(readPlanMarks('u2', storage), {}, 'another teacher on the same phone sees none of it')
rememberPlanMarks('', mine, storage)
assert.equal(box.size, 1, 'nothing is kept without a teacher')

for (const bad of ['not json', 'null', '[]', '{"english:F2":null}', '{"english:F2":{"F2-1":"many"}}']) {
  box.set('zedexams:sba-secondary-marks:u3', bad)
  assert.deepEqual(readPlanMarks('u3', storage), {}, bad)
}
const broken = { getItem() { throw new Error('private') }, setItem() { throw new Error('full') } }
assert.deepEqual(readPlanMarks('u1', broken), {})
rememberPlanMarks('u1', mine, broken)
console.log('planMarks: all checks passed')
