/**
 * "Change the limit" on /admin/ai-costs: nothing is saved without the question,
 * a slip is stopped before it, and a big jump is typed twice.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const mockSave = vi.fn()
vi.mock('../lib/aiBudget', () => ({ saveAiMonthlyLimit: (...a) => mockSave(...a) }))

import LimitEditor from './LimitEditor'

const limit = {
  setUsd: null, setAtMs: null, setByEmail: null, automaticUsd: 25, automaticShare: 0.3,
  minUsd: 10, maxUsd: 300, bigJump: 2,
}
const budget = { enabled: true, mode: 'revenue_linked', budgetUsd: 25, monthCostUsd: 23.61, overBudget: false }

const onSaved = vi.fn()
const show = (props) => render(
  <LimitEditor limit={limit} budget={budget} month="2026-12" onSaved={onSaved} {...props} />,
)
const box = () => screen.getByLabelText('New monthly limit, in US dollars')
const type = (text) => {
  fireEvent.change(box(), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Set the limit' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mockSave.mockResolvedValue({ changed: true })
})

describe('LimitEditor', () => {
  it('asks first, says what it can cost, then saves', async () => {
    show()
    expect(screen.getByText(/The limit is automatic: \$25 now/)).toBeInTheDocument()
    type('35')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Raise the limit to $35?')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('up to $35 in real money every month')
    expect(mockSave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Set it to $35' }))
    expect(await screen.findByRole('status')).toHaveTextContent('The limit is now $35')
    expect(mockSave).toHaveBeenCalledWith({ limitUsd: 35, typedAgainUsd: null })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(box()).toHaveValue('')
  })

  it('saves nothing when the question is closed', () => {
    show()
    type('35')
    fireEvent.click(screen.getByRole('button', { name: 'Leave it as it is' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(mockSave).not.toHaveBeenCalled()
  })

  it.each(['', '0', '350', '35.5'])('stops "%s" before the question', (text) => {
    show()
    type(text)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('wants a big jump typed a second time', async () => {
    show()
    type('250')
    const go = screen.getByRole('button', { name: 'Set it to $250' })
    expect(go).toBeDisabled()
    const again = screen.getByLabelText(/Type 250 again/)
    fireEvent.change(again, { target: { value: '25' } })
    expect(go).toBeDisabled()
    fireEvent.change(again, { target: { value: '250' } })
    fireEvent.click(go)
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ limitUsd: 250, typedAgainUsd: 250 }))
  })

  it('goes back to the automatic limit', async () => {
    show({
      limit: { ...limit, setUsd: 40, setByEmail: 'boss@example.com', setAtMs: Date.UTC(2026, 11, 31, 6, 12) },
      budget: { ...budget, mode: 'admin', budgetUsd: 40 },
    })
    expect(screen.getByText(/Set by boss@example.com on 31 December 2026, 08:12/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Go back to the automatic limit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Go back to automatic' }))
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ limitUsd: null, typedAgainUsd: null }))
  })

  it('keeps the question open and says so when saving fails', async () => {
    mockSave.mockRejectedValue(new Error('internal'))
    show()
    type('35')
    fireEvent.click(screen.getByRole('button', { name: 'Set it to $35' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the limit')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
  })
})
