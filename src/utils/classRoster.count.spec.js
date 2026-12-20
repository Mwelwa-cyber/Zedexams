/**
 * The live learner count behind the Class List card, and the stored
 * learnerCount upkeep, both read a status the way the class page does.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const countResults = []
const getCountFromServer = vi.fn(async () => ({ data: () => ({ count: countResults.shift() }) }))
const getDocs = vi.fn()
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
  writeBatch: vi.fn(),
}))
vi.mock('../firebase/config', () => ({ db: {} }))

import { countActiveRoster, recountRegister, NON_ACTIVE_STORED_STATUSES } from './classRoster'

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
