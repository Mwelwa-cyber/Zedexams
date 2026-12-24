#!/usr/bin/env node
/** Run: npm run test:lesson-class-counts */
import assert from 'node:assert/strict'
import test from 'node:test'
import { onlyClassForGrade, countBoysAndGirls, classCountsFor } from './classCounts.js'

const M = { gender: 'M', status: 'active' }
const F = { gender: 'F', status: 'active' }

test('two classes of one grade give no number', () => {
  const regs = [{ id: 'a', grade: '5' }, { id: 'b', grade: '5' }, { id: 'c', grade: '7' }]
  assert.equal(onlyClassForGrade(regs, 'Grade 5'), null)
  assert.equal(onlyClassForGrade(regs, 'Grade 7').id, 'c')
  assert.equal(onlyClassForGrade([{ id: 'x', grade: '7', status: 'archived' }], 'Grade 7'), null)
  assert.equal(onlyClassForGrade(regs, ''), null)
})

test('learners who left are not counted, and an unknown gender gives no number', () => {
  assert.deepEqual(countBoysAndGirls([M, F, F, { gender: 'M', status: 'transferred' }]), { boys: 1, girls: 2 })
  assert.equal(countBoysAndGirls([M, { gender: null, status: 'active' }]), null)
  assert.equal(countBoysAndGirls([]), null)
})

test('a slow or failed lookup never holds the plan back', async () => {
  const base = { uid: 'u', grade: 'Grade 7', listRoster: async () => [M, F] }
  assert.deepEqual(await classCountsFor({ ...base, listRegisters: async () => [{ id: 'c', grade: '7' }] }), { boys: 1, girls: 1 })
  assert.equal(await classCountsFor({ ...base, listRegisters: async () => { throw new Error('offline') } }), null)
  assert.equal(await classCountsFor({ ...base, waitMs: 20, listRegisters: () => new Promise(() => {}) }), null)
})
