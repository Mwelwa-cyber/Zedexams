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
  it('says it is not sure when a prompt may be live, and checks again instead of failing', async () => {
    initiate.mockRejectedValue(Object.assign(
      new Error('If a prompt appears on your phone, approve it. Otherwise wait a minute, then try again.'),
      { code: 'functions/unavailable', details: { code: 'payment-unclear' } },
    ))
    render(<TopUpModal onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '0977740465' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pay K25' }))
    expect(await screen.findByText('We are not sure your payment started')).toBeInTheDocument()
    expect(screen.getByText(/you will not pay twice/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(initiate).toHaveBeenCalledTimes(2)
    // An ordinary tap of Pay may buy a second credit; Check again may not.
    expect(initiate.mock.calls[0][0]).not.toHaveProperty('checkAgain')
    expect(initiate.mock.calls[1][0]).toMatchObject({ checkAgain: true, startedAgoMs: expect.any(Number) })
    expect(await screen.findByRole('button', { name: 'Check again' })).toBeEnabled()
    expect(screen.queryByText(/connect to the internet/i)).toBeNull()
  })

  it('says the credit was added when Check again finds the payment', async () => {
    initiate.mockReset()
      .mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'functions/deadline-exceeded' }))
      .mockResolvedValueOnce({ paymentId: 'pay_1', status: 'successful', alreadyPaid: true })
    render(<TopUpModal onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '0977740465' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pay K25' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Check again' }))
    expect(screen.queryByLabelText('Mobile number')).toBeNull()
    expect(await screen.findByText(/Credit added/)).toBeInTheDocument()
  })
})
