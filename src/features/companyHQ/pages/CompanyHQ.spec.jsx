/**
 * CompanyHQ.spec — a month whose figures could not be read is not a month with
 * nothing in it.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), doc: vi.fn(), limit: vi.fn(), orderBy: vi.fn(), query: vi.fn(), where: vi.fn(),
  getDoc: vi.fn(async () => ({ exists: () => false })),
  getDocs: vi.fn(async () => mocks.snap),
  onSnapshot: vi.fn(() => () => {}),
}))
const mocks = vi.hoisted(() => ({ snap: { docs: [], empty: true }, getRevenueByDay: vi.fn(), listDailyUsage: vi.fn() }))
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => ({ getRevenueByDay: mocks.getRevenueByDay }) }))
vi.mock('../../../utils/aiCosts', () => ({ listDailyUsage: mocks.listDailyUsage }))

import CompanyHQ from './CompanyHQ'
import { AGENTS } from '../lib/companyOrg'
import { AGENTS as ROSTER } from '../../../config/agents'

describe('CompanyHQ', () => {
  beforeEach(() => { mocks.snap = { docs: [], empty: true } })

  it('says the figures could not be loaded, and recovers on Try again', async () => {
    mocks.listDailyUsage.mockResolvedValue([])
    mocks.getRevenueByDay.mockRejectedValueOnce(new Error('offline'))
    render(<CompanyHQ />)
    expect(await screen.findByText(/Could not load this month/)).toBeInTheDocument()
    expect(screen.queryByText(/Example figures/)).toBeNull()

    mocks.getRevenueByDay.mockResolvedValue([{ date: new Date(), revenue: 50, activations: 1 }])
    fireEvent.click(screen.getByText('Try again'))
    expect(await screen.findByText('Paid this month')).toBeInTheDocument()
    expect(screen.queryByText(/Could not load this month/)).toBeNull()
  })

  it('shows zero for a month that really is empty, never examples', async () => {
    mocks.listDailyUsage.mockResolvedValue([])
    mocks.getRevenueByDay.mockResolvedValue([])
    render(<CompanyHQ />)
    expect(await screen.findByText('Paid this month')).toBeInTheDocument()
    expect(await screen.findByText('No activity yet.')).toBeInTheDocument()
    expect(screen.queryByText(/Example figures/)).toBeNull()
    expect(screen.queryByText(/Reconciled 3/)).toBeNull()

    // Preview is only ever a person's choice, and says what it is.
    fireEvent.click(screen.getByRole('button', { name: 'preview' }))
    expect(screen.getByText(/Example figures/)).toBeInTheDocument()
  })

  it('says it could not look instead of inventing activity', async () => {
    mocks.snap = { docs: [], empty: true, metadata: { fromCache: true } }
    mocks.listDailyUsage.mockResolvedValue([])
    mocks.getRevenueByDay.mockResolvedValue([])
    render(<CompanyHQ />)
    expect(await screen.findByText('Could not load the activity')).toBeInTheDocument()
    expect(screen.queryByText(/has not run yet/)).toBeNull()
  })

  it('names a job from its brief', async () => {
    const job = { agentId: 'reva', department: 'content', status: 'done', input: { brief: { tool: 'lesson_plan', topic: 'Types of Soil' } } }
    mocks.snap = { docs: [{ id: 'j', data: () => job }], empty: false }
    render(<CompanyHQ />)
    expect(await screen.findByText(/Lesson Plan: Types of Soil/)).toBeInTheDocument()
  })

  it('has the same agents as the AI agents page', () => {
    expect(AGENTS.map((a) => a.id).sort()).toEqual(ROSTER.map((a) => a.id).sort())
  })
})
