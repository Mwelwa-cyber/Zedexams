import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

const fs = vi.hoisted(() => ({}))
const grantPremium = vi.hoisted(() => vi.fn(async () => ({ data: {} })))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin' } }) }))
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => fs }))
vi.mock('../../../utils/invoices', () => ({ resendInvoiceEmail: vi.fn() }))
vi.mock('../../../utils/adminUsersService', () => ({ adminSetUserRole: vi.fn() }))
vi.mock('../lib/whatsapp', () => ({
  sendActivationConfirmation: vi.fn(async () => ({ status: 'skipped' })),
  sendExpiryReminders: vi.fn(),
}))
vi.mock('../lib/adminPaymentsService', () => ({
  adminConfirmPayment: vi.fn(), adminRejectPayment: vi.fn(),
  adminGrantPremium: grantPremium, adminRevokePremium: vi.fn(),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import PaymentsPanel from './PaymentsPanel'
import { customerWhatsAppUrl } from '../lib/whatsappLink'

function day(offset, revenue) {
  const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() + offset)
  return { date, revenue, activations: revenue ? 1 : 0 }
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(fs, {
    getPendingPayments: vi.fn(async () => []),
    getAllPayments: vi.fn(async () => []),
    getAllUsers: vi.fn(async () => []),
    getTodayPaymentStats: vi.fn(async () => ({ revenue: 0, activations: 0 })),
    getActivePremiumCount: vi.fn(async () => 0),
    getRecentConfirmedPayments: vi.fn(async () => []),
    getTodayConfirmedPayments: vi.fn(async () => []),
    getRevenueByDay: vi.fn(async () => []),
    findUserByEmail: vi.fn(async () => null),
    getMyPayments: vi.fn(async () => []),
    confirmPayment: vi.fn(), rejectPayment: vi.fn(), grantPremium: vi.fn(),
    revokePremium: vi.fn(), grantAccessByEmail: vi.fn(),
  })
})

const openTab = (name) => fireEvent.click(screen.getByRole('button', { name }))

describe('PaymentsPanel', () => {
  it('says the read failed instead of "No payments"', async () => {
    fs.getPendingPayments.mockRejectedValueOnce(new Error('offline'))
    render(<PaymentsPanel />)
    openTab(/Pending/)
    expect(await screen.findByText(/Could not load payments/)).toBeInTheDocument()
    expect(screen.queryByText('No payments')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No payments')).toBeInTheDocument()
  })

  it('ignores a slow answer for a tab the admin has left', async () => {
    let finishAll
    fs.getAllPayments.mockImplementation(() => new Promise((r) => { finishAll = r }))
    fs.getPendingPayments.mockResolvedValue([{ id: 'p', displayName: 'Waiting', status: 'pending', planId: 'monthly' }])
    render(<PaymentsPanel />)
    openTab(/All Payments/)
    openTab(/Pending/)
    await screen.findByText('Waiting')
    await act(async () => finishAll([{ id: 's', displayName: 'Settled', status: 'successful', planId: 'monthly' }]))
    expect(screen.queryByText('Settled')).toBeNull()
    expect(screen.getByText('Waiting')).toBeInTheDocument()
  })

  it('lets an admin confirm or reject a payment held for a wrong amount', async () => {
    fs.getPendingPayments.mockResolvedValue([
      { id: 'm', displayName: 'Short', status: 'amount_mismatch', planId: 'monthly', amountZMW: 50, collectedAmount: 40 },
    ])
    render(<PaymentsPanel />)
    openTab(/Pending/)
    expect(await screen.findByText(/collected 40, price K50/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirm/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Reject/ })).toBeEnabled()
  })

  it('takes a filled-in number back out when the email changes, but not a typed one', async () => {
    fs.findUserByEmail.mockImplementation(async (email) => (
      email === 'a@x.zm' ? { id: 'a', email, subscriptionPhoneNumber: '0977000001' } : null))
    render(<PaymentsPanel />)
    const email = screen.getByPlaceholderText('parent.mwape@gmail.com')
    const phone = screen.getByPlaceholderText('0977 740 465')
    fireEvent.change(email, { target: { value: 'a@x.zm' } })
    await waitFor(() => expect(phone.value).toBe('0977000001'))
    fireEvent.change(email, { target: { value: 'b@x.zm' } })
    expect(phone.value).toBe('')
    fireEvent.change(phone, { target: { value: '0966111111' } })
    fireEvent.change(email, { target: { value: 'c@x.zm' } })
    expect(phone.value).toBe('0966111111')
  })

  it('refuses a learner plan on a teacher row and grants a teacher plan', async () => {
    fs.getAllUsers.mockResolvedValue([{ id: 't1', displayName: 'Mrs Banda', role: 'teacher' }])
    render(<PaymentsPanel />)
    openTab(/Users & Roles/)
    fireEvent.click(await screen.findByRole('button', { name: '⭐ Grant' }))
    expect(screen.getByText(/This is a teacher account/)).toBeInTheDocument()
    expect(grantPremium).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Plan to grant'), { target: { value: 'max_monthly' } })
    fireEvent.click(screen.getByRole('button', { name: '⭐ Grant' }))
    await waitFor(() => expect(grantPremium).toHaveBeenCalled())
    expect(grantPremium.mock.calls[0][0]).toMatchObject({ uid: 't1', planId: 'max_monthly' })
  })

  it('exports every payment of the day, not the recent table', async () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({ id: `p${i}`, confirmedAt: new Date(), amountZMW: 50 }))
    fs.getTodayConfirmedPayments.mockResolvedValue(rows)
    let blob
    URL.createObjectURL = vi.fn((b) => { blob = b; return 'blob:x' })
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<PaymentsPanel />)
    fireEvent.click(screen.getByRole('button', { name: /Export today's sales/ }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    const text = await new Promise((resolve) => {
      const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsText(blob)
    })
    expect(text.trim().split('\n')).toHaveLength(26)
    click.mockRestore()
  })

  it('compares yesterday with the same weekday a week earlier', async () => {
    // today-8 K100, today-6 K999 (the day it used to compare with), yesterday K150.
    fs.getRevenueByDay.mockResolvedValue([
      day(-8, 100), day(-7, 0), day(-6, 999), day(-5, 0), day(-4, 0), day(-3, 0), day(-2, 0), day(-1, 150), day(0, 0),
    ])
    render(<PaymentsPanel />)
    expect(await screen.findByText(/50% vs. last week/)).toBeInTheDocument()
    expect(fs.getRevenueByDay.mock.calls[0][0]).toBe(9)
    expect(screen.getByRole('list', { name: /Daily revenue/ }).children).toHaveLength(7)
  })
})

describe('customerWhatsAppUrl', () => {
  it('opens a chat with the customer, or lets the admin pick', () => {
    for (const phone of ['0977 740 465', '+260 977 740 465', '260977740465', '977740465']) {
      expect(customerWhatsAppUrl(phone, 'Hi')).toBe('https://wa.me/260977740465?text=Hi')
    }
    expect(customerWhatsAppUrl('+27 82 123 4567', 'Hi')).toBe('https://wa.me/27821234567?text=Hi')
    expect(customerWhatsAppUrl('', 'Hi')).toBe('https://wa.me/?text=Hi')
    expect(customerWhatsAppUrl('0977', 'Hi')).toBe('https://wa.me/?text=Hi')
    expect(customerWhatsAppUrl('09777404651', 'Hi')).toBe('https://wa.me/?text=Hi')
  })
})
