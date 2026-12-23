import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: { role: 'teacher' }, currentUser: { uid: 'u1' } }),
}))
const initiate = vi.hoisted(() => vi.fn())
vi.mock('../../../utils/lenco', () => ({
  OPERATORS: [{ id: 'airtel', label: 'Airtel Money', prefixes: ['097'] }],
  detectOperator: () => 'airtel',
  initiateLencoPayment: initiate,
  looksLikeZambianPhone: () => true,
  pollLencoStatus: vi.fn(),
  resolveOperator: () => 'airtel',
  submitLencoOtp: vi.fn(),
}))

import TopUpModal from './TopUpModal'

describe('TopUpModal', () => {
  it('shows the server advice when a prompt may be live, not a connection error', async () => {
    initiate.mockRejectedValue(Object.assign(
      new Error('If a prompt appears on your phone, approve it. Otherwise wait a minute, then try again.'),
      { code: 'functions/unavailable', details: { code: 'payment-unclear' } },
    ))
    render(<TopUpModal onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '0977740465' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pay K25' }))
    expect(await screen.findByText(/If a prompt appears on your phone, approve it/)).toBeInTheDocument()
    expect(screen.queryByText(/connect to the internet/i)).toBeNull()
  })
})
