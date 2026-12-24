import { expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'

const rows = [
  { id: 'free', planName: 'Monthly', provider: 'manual_grant', source: 'admin_grant', amountZMW: 0, status: 'confirmed' },
  { id: 'paid', planName: 'Weekly', provider: 'lenco', amountZMW: 15, status: 'successful' },
]
const getMyPayments = vi.fn(async () => rows)
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'u' } }) }))
vi.mock('../../../hooks/useLearnerFirestore', () => ({ useLearnerFirestore: () => ({ getMyPayments }) }))

import PaymentHistoryCard from './PaymentHistoryCard'

it('shows access given for nothing as free access, not as a payment of K0', async () => {
  render(<PaymentHistoryCard />)
  const [free, paid] = await screen.findAllByRole('listitem')
  expect(within(free).getByText('Free access')).toBeInTheDocument()
  expect(free).not.toHaveTextContent('K0')
  expect(free).not.toHaveTextContent('Paid')
  expect(paid).toHaveTextContent('K15')
  expect(within(paid).getByText('Paid')).toBeInTheDocument()
})

it('says Refunded to the customer', async () => {
  getMyPayments.mockResolvedValueOnce([
    { id: 'back', planName: 'Weekly', provider: 'lenco', amountZMW: 15, status: 'successful', refund: { amountZMW: 15, reason: 'private words' } },
  ])
  render(<PaymentHistoryCard />)
  const row = await screen.findByRole('listitem')
  expect(within(row).getByText('Refunded')).toBeInTheDocument()
  expect(row).not.toHaveTextContent('private words')
})
