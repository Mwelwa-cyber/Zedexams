import { beforeEach, describe, expect, it, vi } from 'vitest'

// The admin's money figures, over the same three payments: one whole, one
// partly given back, one given back in full.
const h = vi.hoisted(() => ({ rows: [] }))
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  collection: () => ({}), query: () => ({}), where: () => null, orderBy: () => null, limit: () => null,
  getCountFromServer: async () => ({ data: () => ({ count: 0 }) }),
  getDocs: async () => ({ size: h.rows.length, empty: !h.rows.length, metadata: { fromCache: false }, docs: h.rows.map((data, i) => ({ id: `p${i}`, data: () => data })) }),
}))
vi.mock('../../firebase/config', () => ({ default: {}, db: {} }))

const { getRevenueByDay, getTodayPaymentStats, getWeekOnWeek } = await import('./adminData.js')

const stamp = (d) => ({ toDate: () => d, toMillis: () => d.getTime() })
beforeEach(() => {
  const confirmedAt = stamp(new Date())
  h.rows = [
    { status: 'successful', amountZMW: 50, confirmedAt },
    { status: 'confirmed', amountZMW: 50, amountReceivedZMW: 40, refund: { amountZMW: 15 }, confirmedAt },
    { status: 'successful', amountZMW: 15, refund: { amountZMW: 15 }, confirmedAt },
  ]
})

describe('money given back is not income', () => {
  it('today', async () => {
    expect(await getTodayPaymentStats({ throwOnError: true })).toEqual({ activations: 3, revenue: 75 })
  })
  it('the seven-day chart, the dashboard and the company page', async () => {
    const days = await getRevenueByDay(7, { throwOnError: true })
    expect(days.at(-1)).toMatchObject({ revenue: 75, activations: 3 })
  })
  it('the number of payments on the analytics page', async () => {
    expect((await getWeekOnWeek()).payments).toEqual([2, 0])
  })
})
