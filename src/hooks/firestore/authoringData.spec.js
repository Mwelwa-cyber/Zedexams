/**
 * What a paper save sends to Firestore: removed questions go in the same batch
 * as the last question writes, and one still in the paper is never deleted.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const batches = vi.hoisted(() => [])
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...path) => ({ path: path.join('/') }),
  doc: (first, ...path) => ({ id: path.at(-1) || 'new-id', path: path.join('/') || first.path }),
  writeBatch: () => {
    const ops = []
    return {
      set: ref => ops.push(['set', ref.id]),
      update: ref => ops.push(['update', ref.id]),
      delete: ref => ops.push(['delete', ref.id]),
      commit: async () => { batches.push(ops) },
    }
  },
  updateDoc: vi.fn(async () => {}), serverTimestamp: () => 'now', deleteField: () => 'gone',
  getDoc: vi.fn(), getDocs: vi.fn(), getDocsFromCache: vi.fn(), addDoc: vi.fn(), deleteDoc: vi.fn(),
  query: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn(),
}))
vi.mock('../../firebase/config', () => ({ db: {} }))
vi.mock('../../utils/questionWritePayload.js', () => ({
  normalizeQuestionPayload: async q => q, clearedQuestionFields: () => [],
}))

import { updateAssessmentWithQuestions } from './authoringData.js'

const question = (localId, _id = null) => ({ localId, _id, text: localId })
const many = (count, prefix) => Array.from({ length: count }, (_, i) => `${prefix}${i}`)

describe('updateAssessmentWithQuestions', () => {
  beforeEach(() => { batches.length = 0 })

  it('deletes removed questions with the writes, and keeps one still in the paper', async () => {
    const ids = await updateAssessmentWithQuestions('p', {}, [question('a', 'A'), question('b')], ['A', 'OLD'])
    expect(batches).toEqual([[['update', 'A'], ['set', 'new-id'], ['delete', 'OLD']]])
    expect(ids).toEqual([{ localId: 'a', id: 'A' }, { localId: 'b', id: 'new-id' }])
  })

  it('deletes every removed question when they do not fit in one batch', async () => {
    const old = many(900, 'old')
    await updateAssessmentWithQuestions('p', {}, many(3, 'q').map(id => question(id, id)), old)
    expect(Math.max(...batches.map(ops => ops.length))).toBeLessThanOrEqual(500)
    expect(batches.flat().filter(([op]) => op === 'delete').map(([, id]) => id)).toEqual(old)
  })

  it('deletes them when no question is left', async () => {
    await updateAssessmentWithQuestions('p', {}, [], ['OLD'])
    expect(batches).toEqual([[['delete', 'OLD']]])
  })
})
