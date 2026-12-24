import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ records: [], writes: [] }))

vi.mock('../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', async (orig) => ({
  ...(await orig()),
  collection: () => ({}), query: () => ({}), orderBy: () => ({}), limit: () => ({}), where: () => ({}),
  doc: (...path) => path.at(-1),
  serverTimestamp: () => 'now',
  getDocs: async () => ({ docs: h.records.map((r) => ({ id: r.id, data: () => r })) }),
  updateDoc: async (ref, patch) => { h.writes.push([ref, patch]) },
}))

import { recordsMissingLearner, reconcileNewLearner } from './classRecords'

const record = (id, fields) => ({
  id, title: id, subject: 'english', year: 2026, columns: [], marks: {}, rosterSnapshot: [], ...fields,
})

beforeEach(() => {
  h.writes = []
  h.records = [
    record('test-t2', { type: 'assessment', term: 'Term 2' }),
    record('test-t1', { type: 'assessment', term: 'Term 1' }),
    record('sba', { type: 'sba', term: '' }),
    record('final', { type: 'sba_final', term: '' }),
    record('sba-old', { type: 'sba', term: '', year: 2025 }),
    record('no-term', { type: 'assessment', term: '' }),
  ]
})

describe('a learner who joins during the year', () => {
  const now = { term: 'Term 2', year: 2026 }

  it('is offered this term, and the SBA sheets of the year', async () => {
    const missing = await recordsMissingLearner('c1', 'r9', now)
    expect(missing.map((r) => r.id)).toEqual(['test-t2', 'sba', 'final'])
  })

  it('is offered records with no term too when the class has none saved', async () => {
    const missing = await recordsMissingLearner('c1', 'r9', { ...now, includeNoTerm: true })
    expect(missing.map((r) => r.id)).toEqual(['test-t2', 'sba', 'final', 'no-term'])
  })

  it('is added to them, with no marks', async () => {
    const updated = await reconcileNewLearner('c1', { id: 'r9', fullName: 'New Pupil' }, { scope: 'all-term', ...now })
    expect(updated).toBe(3)
    expect(h.writes.find(([id]) => id === 'sba')[1].rosterSnapshot.map((s) => s.rosterId)).toEqual(['r9'])
  })
})
