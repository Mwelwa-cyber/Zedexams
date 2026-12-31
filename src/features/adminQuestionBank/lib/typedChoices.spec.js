/** Taking the choices out of a bank question's words, and putting them back. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = vi.hoisted(() => new Map())
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('firebase/firestore', () => {
  const nothing = () => ({})
  return {
    collection: nothing, query: nothing, where: nothing, limit: nothing, orderBy: nothing, startAfter: nothing, documentId: nothing,
    getDocs: nothing, getDoc: nothing, addDoc: nothing, setDoc: nothing, updateDoc: nothing, deleteDoc: nothing, writeBatch: nothing,
    getCountFromServer: nothing, increment: n => n, serverTimestamp: () => 'now', deleteField: () => undefined,
    doc: (_db, _collection, id) => id,
    runTransaction: async (_db, fn) => fn({
      get: async id => ({ exists: () => store.has(id), data: () => store.get(id) }),
      update: (id, data) => store.set(id, { ...store.get(id), ...data }),
    }),
  }
})

import { putTypedChoicesBack, takeOutTypedChoices } from './adminQuestionBankService'
import { questionFingerprint } from '../../../utils/questionBankCore'

const before = 'Which is a factor of 12? A. 5 B. 7 C. 4'
const after = 'Which is a factor of 12?'
const question = { type: 'mcq', text: before, options: ['5', '7', '4'], correctAnswer: 2, passage: null }
const row = (over = {}) => ({
  data: JSON.stringify(question), reviewStatus: 'approved', masterEligible: true, topic: 'Numbers', version: 3, updatedAt: 'then', ...over,
})
const saved = id => JSON.parse(store.get(id).data)

describe('choices typed twice', () => {
  beforeEach(() => { store.clear() })

  it('changes only the words, on the question and its copies, and a shared one stays shared', async () => {
    store.set('a', row())
    store.set('b', row({ reviewStatus: 'needs_admin', masterEligible: false }))
    expect(await takeOutTypedChoices({ ids: ['a', 'b'], before, after })).toEqual(['a', 'b'])
    expect(saved('a')).toEqual({ ...question, text: after })
    expect(store.get('a')).toMatchObject({
      reviewStatus: 'approved', masterEligible: true, topic: 'Numbers', version: 3, preview: after,
      fingerprint: questionFingerprint({ ...question, text: after }), updatedAt: 'now',
    })
    expect(store.get('b')).toMatchObject({ reviewStatus: 'needs_admin', masterEligible: false })
  })

  it('leaves a question alone that changed since it was looked up, or is gone', async () => {
    const other = JSON.stringify({ ...question, text: 'Something else' })
    store.set('a', row({ data: other }))
    expect(await takeOutTypedChoices({ ids: ['a', 'gone'], before, after })).toEqual([])
    expect(store.get('a')).toEqual(row({ data: other }))
  })

  it('puts the words back exactly, unless they were edited since', async () => {
    const stored = { ...question, textJSON: { type: 'doc', content: [] } }
    store.set('a', row({ data: JSON.stringify(stored) }))
    await takeOutTypedChoices({ ids: ['a'], before, after })
    // The studio reads `textJSON` first, so the old words must not stay in it.
    expect(saved('a')).not.toHaveProperty('textJSON')
    expect(await putTypedChoicesBack({ ids: ['a'], after })).toEqual(['a'])
    expect(saved('a')).toEqual(stored)
    expect(store.get('a').wordsBefore).toBeUndefined()
    expect(await putTypedChoicesBack({ ids: ['a'], after })).toEqual([])
  })
})
