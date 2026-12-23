/**
 * CompanyHQ.spec — a month whose figures could not be read is not a month with
 * nothing in it.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), doc: vi.fn(), limit: vi.fn(), orderBy: vi.fn(), query: vi.fn(), where: vi.fn(),
  getDoc: vi.fn(async () => ({ exists: () => false })),
  getDocs: vi.fn(async () => ({ docs: [], empty: true })),
  onSnapshot: vi.fn(() => () => {}),
}))
const mocks = vi.hoisted(() => ({ getRevenueByDay: vi.fn(), listDailyUsage: vi.fn() }))
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => ({ getRevenueByDay: mocks.getRevenueByDay }) }))
vi.mock('../../../utils/aiCosts', () => ({ listDailyUsage: mocks.listDailyUsage }))

import CompanyHQ from './CompanyHQ'

describe('CompanyHQ', () => {
  it('says the figures could not be loaded, and recovers on Try again', async () => {
    mocks.listDailyUsage.mockResolvedValue([])
    mocks.getRevenueByDay.mockRejectedValueOnce(new Error('offline'))
    render(<CompanyHQ />)
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument()
    expect(screen.queryByText(/No live revenue or AI spend recorded/)).toBeNull()

    mocks.getRevenueByDay.mockResolvedValue([{ date: new Date(), revenue: 50, activations: 1 }])
    fireEvent.click(screen.getByText('Try again'))
    expect(await screen.findByText('Revenue · MTD')).toBeInTheDocument()
    expect(screen.queryByText(/could not be loaded/)).toBeNull()
  })

  it('still shows the preview for a month that really is empty', async () => {
    mocks.listDailyUsage.mockResolvedValue([])
    mocks.getRevenueByDay.mockResolvedValue([])
    render(<CompanyHQ />)
    expect(await screen.findByText(/No live revenue or AI spend recorded/)).toBeInTheDocument()
  })
})
