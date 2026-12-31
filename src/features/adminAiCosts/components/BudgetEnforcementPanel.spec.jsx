/**
 * BudgetEnforcementPanel — the /admin/ai-costs budget-enforcement card.
 * Guards the disabled-ceiling message, the armed view (ceiling, month-to-date,
 * bucket hold, per-provider rows, released/expired footer, partial warning),
 * and the fail-soft error state.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const mockGetBudgetEnforcement = vi.fn()
const mockSave = vi.fn()
vi.mock('../lib/aiBudget', () => ({
  saveAiMonthlyLimit: (...a) => mockSave(...a),
  getBudgetEnforcement: (...a) => mockGetBudgetEnforcement(...a),
}))
vi.mock('../../../shared/components/Skeleton', () => ({ default: () => <div data-testid="skeleton" /> }))

import BudgetEnforcementPanel from './BudgetEnforcementPanel'

const armedFixture = {
  month: '2099-01',
  budget: {
    enabled: true,
    mode: 'static',
    budgetUsd: 50,
    monthCostUsd: 12.5,
    ratio: 0.25,
    overBudget: false,
    warning: false,
  },
  reservedNowUsd: 12.62,
  enforcedProviders: ['anthropic', 'openai', 'gemini', 'embeddings'],
  providers: [
    { provider: 'anthropic', settledUsd: 10, settledCount: 40, openUsd: 0.1, openCount: 1 },
    { provider: 'openai', settledUsd: 2.5, settledCount: 300, openUsd: 0, openCount: 0 },
    { provider: 'gemini', settledUsd: 0, settledCount: 0, openUsd: 0.02, openCount: 2 },
    { provider: 'embeddings', settledUsd: 0, settledCount: 0, openUsd: 0, openCount: 0 },
  ],
  releasedCount: 3,
  expiredCount: 1,
  partial: false,
}

beforeEach(() => {
  vi.clearAllMocks()
  mockGetBudgetEnforcement.mockResolvedValue(armedFixture)
})

describe('BudgetEnforcementPanel', () => {
  it('renders the armed ceiling with KPIs and per-provider rows', async () => {
    render(<BudgetEnforcementPanel />)
    expect(await screen.findByText('Within the limit')).toBeInTheDocument()
    expect(screen.getByText('$50.00')).toBeInTheDocument()
    expect(screen.getByText('$12.50')).toBeInTheDocument()
    expect(screen.getByText('25% of the limit')).toBeInTheDocument()
    expect(screen.getByText('$12.62')).toBeInTheDocument()
    // Provider rows carry the enforced settled spend.
    expect(screen.getByText('Anthropic (writing tools)')).toBeInTheDocument()
    expect(screen.getByText('$10.00')).toBeInTheDocument()
    expect(screen.getByText('OpenAI (marking, pictures)')).toBeInTheDocument()
    // Footer counts.
    expect(screen.getByText(/3 not used/)).toBeInTheDocument()
    expect(screen.getByText(/1 never finished/)).toBeInTheDocument()
  })

  it('shows the over-budget badge and red bar when the ceiling is hit', async () => {
    mockGetBudgetEnforcement.mockResolvedValue({
      ...armedFixture,
      budget: { ...armedFixture.budget, monthCostUsd: 55, ratio: 1.1, overBudget: true },
    })
    render(<BudgetEnforcementPanel />)
    expect(await screen.findByText('Over the limit: AI is paused')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  })

  it('explains when no ceiling is armed', async () => {
    mockGetBudgetEnforcement.mockResolvedValue({
      ...armedFixture,
      budget: { enabled: false, mode: 'static', budgetUsd: 0, monthCostUsd: 0, ratio: 0 },
      providers: armedFixture.providers.map((p) => ({
        ...p, settledUsd: 0, settledCount: 0, openUsd: 0, openCount: 0,
      })),
      reservedNowUsd: 0,
      releasedCount: 0,
      expiredCount: 0,
    })
    render(<BudgetEnforcementPanel />)
    expect(await screen.findByText('No monthly limit')).toBeInTheDocument()
    expect(screen.getByText(/counted but not stopped/)).toBeInTheDocument()
  })

  it('flags a partial (degraded) aggregate read', async () => {
    mockGetBudgetEnforcement.mockResolvedValue({ ...armedFixture, partial: true })
    render(<BudgetEnforcementPanel />)
    expect(await screen.findByText(/some numbers could not be loaded/)).toBeInTheDocument()
  })

  it('changes the limit and shows the new one', async () => {
    const limit = {
      setUsd: null, setAtMs: null, setByEmail: null, automaticUsd: 25, automaticShare: 0.3,
      minUsd: 10, maxUsd: 300, bigJump: 2,
    }
    const at = (budgetUsd, mode, setUsd) => ({
      ...armedFixture, limit: { ...limit, setUsd }, budget: { ...armedFixture.budget, budgetUsd, mode },
    })
    mockGetBudgetEnforcement.mockResolvedValueOnce(at(25, 'revenue_linked', null)).mockResolvedValue(at(35, 'admin', 35))
    mockSave.mockResolvedValue({ changed: true })
    render(<BudgetEnforcementPanel />)
    expect(await screen.findByText('$25.00')).toBeInTheDocument()
    expect(screen.getByText('automatic')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('New monthly limit, in US dollars'), { target: { value: '35' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set the limit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Set it to $35' }))
    expect(await screen.findByText('$35.00')).toBeInTheDocument()
    expect(screen.getByText('set by an admin')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('The limit is now $35')
  })

  it('has no box to type in when the server does not say what the limit is', async () => {
    render(<BudgetEnforcementPanel />)
    expect(await screen.findByText('Within the limit')).toBeInTheDocument()
    expect(screen.queryByText('Change the limit')).toBeNull()
  })

  it('degrades to a friendly error when the callable fails', async () => {
    mockGetBudgetEnforcement.mockRejectedValue(new Error('nope'))
    render(<BudgetEnforcementPanel />)
    expect(
      await screen.findByText(/Could not load the monthly limit/),
    ).toBeInTheDocument()
  })
})
