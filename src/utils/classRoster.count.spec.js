/**
 * The live learner count behind the Class List card, and the stored
 * learnerCount upkeep, both read a status the way the class page does.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const countResults = []
const getCountFromServer = vi.fn(async () => ({ data: () => ({ count: countResults.shift() }) }))
const getDocs = vi.fn()
const batchSet = vi.fn()
const updateDoc = vi.fn(async () => {})
const where = vi.fn((field, op, value) => ({ where: [field, op, value] }))

vi.mock('firebase/firestore', () => ({
  addDoc: vi.fn(),
  collection: vi.fn((...path) => ({ path: path.slice(1).join('/') })),
  deleteDoc: vi.fn(),
  doc: vi.fn((...path) => ({ path: path.slice(1).join('/') })),
  getCountFromServer: (...a) => getCountFromServer(...a),
  getDocs: (...a) => getDocs(...a),
  onSnapshot: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn((col, ...constraints) => ({ col, constraints })),
  serverTimestamp: vi.fn(() => 'ts'),
  updateDoc: (...a) => updateDoc(...a),
  where: (...a) => where(...a),
  writeBatch: vi.fn(() => ({ set: (...a) => batchSet(...a), commit: async () => {} })),
}))
vi.mock('../firebase/config', () => ({ db: {} }))

import {
  bulkAddRoster, countActiveRoster, recountRegister, updateRosterEntry, parseRosterFile, NON_ACTIVE_STORED_STATUSES,
} from './classRoster'

beforeEach(() => {
  vi.clearAllMocks()
  countResults.length = 0
})

describe('countActiveRoster', () => {
  it('counts every entry minus those stored under a leaving status, and writes nothing', async () => {
    countResults.push(5, 2) // all entries, leaving entries
    await expect(countActiveRoster('c1')).resolves.toBe(3)
    expect(getCountFromServer).toHaveBeenCalledTimes(2)
    expect(where).toHaveBeenCalledWith('status', 'in', NON_ACTIVE_STORED_STATUSES)
    expect(updateDoc).not.toHaveBeenCalled()
  })

  it('treats the retired "inactive" value as leaving, and never "active"', () => {
    expect(NON_ACTIVE_STORED_STATUSES).toEqual(
      expect.arrayContaining(['transferred', 'withdrawn', 'graduated', 'deceased', 'inactive']),
    )
    expect(NON_ACTIVE_STORED_STATUSES).not.toContain('active')
  })
})

describe('recountRegister', () => {
  it('counts statuses the way the class page reads them', async () => {
    const rows = [{ status: 'active' }, {}, { status: 'Active' }, { status: 'inactive' }, { status: 'transferred' }]
    getDocs.mockResolvedValue({ docs: rows.map((r) => ({ data: () => r })) })
    await recountRegister('c1')
    expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { learnerCount: 3, updatedAt: 'ts' })
  })
})

describe('updateRosterEntry', () => {
  it('clears the leaving details when a learner is set back to Active', async () => {
    getDocs.mockResolvedValue({ docs: [] })
    await updateRosterEntry('c1', 'l1', { status: 'active' })
    expect(updateDoc.mock.calls[0][1]).toEqual({
      status: 'active', leftClassOn: null, leavingReason: null, destinationSchool: null, updatedAt: 'ts',
    })
  })

  it('leaves them alone for any other change', async () => {
    getDocs.mockResolvedValue({ docs: [] })
    await updateRosterEntry('c1', 'l1', { status: 'transferred', leftClassOn: '2026-05-01' })
    await updateRosterEntry('c1', 'l1', { needsReview: false })
    expect(updateDoc.mock.calls[0][1]).toEqual({ status: 'transferred', leftClassOn: '2026-05-01', updatedAt: 'ts' })
    expect(updateDoc.mock.calls.at(-1)[1]).toEqual({ needsReview: false, updatedAt: 'ts' })
  })
})

describe('bulkAddRoster', () => {
  it('numbers a second pasted list after the learners already in the class', async () => {
    const rows = [
      { id: 'a', fullName: 'Alex Lobela', status: 'active', learnerNumber: '1', order: 1 },
      { id: 'b', fullName: 'Bright Kapaso', status: 'active', learnerNumber: '', order: 2 }, // shown as 2
    ]
    getDocs.mockResolvedValue({ docs: rows.map((r) => ({ id: r.id, data: () => r })) })
    await bulkAddRoster('c1', 't1', [
      { fullName: 'Chanda Mumba', learnerNumber: '1' }, { fullName: 'Dalitso Zulu', learnerNumber: '2' },
    ], { dedupe: false })
    expect(batchSet.mock.calls.map(([, p]) => p.learnerNumber)).toEqual(['3', '4'])
  })
})

describe('parseRosterFile', () => {
  it('refuses an old .xls file instead of reading it as text', async () => {
    const file = { name: 'Class.XLS', text: vi.fn() }
    await expect(parseRosterFile(file)).rejects.toThrow(/save it as \.xlsx/)
    expect(file.text).not.toHaveBeenCalled()
  })
})
