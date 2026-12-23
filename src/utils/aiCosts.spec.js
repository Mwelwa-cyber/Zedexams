/** A failed read is an error, never $0, and "7 days" means seven dates. */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ getDoc: vi.fn(), getDocs: vi.fn() }))
vi.mock('../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), doc: vi.fn(), limit: vi.fn(), orderBy: vi.fn(), query: vi.fn(),
  getDoc: (...a) => h.getDoc(...a),
  getDocs: (...a) => h.getDocs(...a),
}))

import { getDayUsage, listDailyUsage, listToolsForDate, sumRecentDays } from './aiCosts'

const none = { forEach: () => {} }

describe('AI cost reads', () => {
  beforeEach(() => {
    h.getDoc.mockReset().mockResolvedValue({ exists: () => false })
    h.getDocs.mockReset().mockResolvedValue(none)
  })

  it('a day with nothing recorded is null, not an error', async () => {
    expect(await getDayUsage('2026-12-20')).toBeNull()
    expect(await listDailyUsage({ days: 3 })).toEqual([])
  })

  it('a read that fails is passed on instead of becoming zero', async () => {
    h.getDocs.mockRejectedValue(new Error('permission-denied'))
    await expect(getDayUsage('2026-12-20')).rejects.toThrow('permission-denied')
    await expect(listDailyUsage({ days: 3 })).rejects.toThrow('permission-denied')
    await expect(listToolsForDate('2026-12-20')).rejects.toThrow('permission-denied')
  })

  it('sums by date, so quiet days do not pull older ones in', () => {
    const now = Date.UTC(2026, 11, 20, 12)
    const rows = [
      { date: '2026-12-01', totalCostUsd: 100 },
      { date: '2026-12-13', totalCostUsd: 50 },
      { date: '2026-12-14', totalCostUsd: 2 },
      { date: '2026-12-20', totalCostUsd: 3 },
    ]
    expect(sumRecentDays(rows, 7, now)).toBe(5)
  })
})
