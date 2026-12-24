import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

const fs = vi.hoisted(() => ({}))
const extra = vi.hoisted(() => ({
  findUserById: vi.fn(async () => null), getConfirmedPaymentsBetween: vi.fn(async () => []),
  getOlderPayments: vi.fn(async () => []), getPaymentsByEmail: vi.fn(async () => []),
}))
const service = vi.hoisted(() => ({
  adminConfirmPayment: vi.fn(async () => ({ data: {} })), adminRejectPayment: vi.fn(async () => ({ data: {} })),
  adminRefundPayment: vi.fn(async () => ({ data: {} })),
  adminGrantPremium: vi.fn(async () => ({ data: {} })), adminRevokePremium: vi.fn(async () => ({ data: {} })),
}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
const checkPayment = vi.hoisted(() => vi.fn())
const sendExpiryReminders = vi.hoisted(() => vi.fn())
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin' } }) }))
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => fs }))
vi.mock('../../../hooks/firestore/adminData', () => extra)
vi.mock('../../../utils/invoices', () => ({ resendInvoiceEmail: vi.fn() }))
vi.mock('../../../utils/lenco', () => ({ getLencoPaymentStatus: checkPayment }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../lib/whatsapp', () => ({ sendActivationConfirmation: vi.fn(async () => ({ status: 'skipped' })), sendExpiryReminders }))
vi.mock('../lib/adminPaymentsService', () => service)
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
    getTodayPaymentStats: vi.fn(async () => ({ revenue: 0, activations: 0 })),
    getActivePremiumCount: vi.fn(async () => 0),
    getRecentConfirmedPayments: vi.fn(async () => []),
    getRevenueByDay: vi.fn(async () => []),
    findUserByEmail: vi.fn(async () => null),
    getMyPayments: vi.fn(async () => []),
    confirmPayment: vi.fn(), rejectPayment: vi.fn(), revokePremium: vi.fn(), grantAccessByEmail: vi.fn(),
  })
})

let address = ''
function Address() { const l = useLocation(); address = l.pathname + l.search; return null }
const open = (at = '/admin/payments') => render(<MemoryRouter initialEntries={[at]}><PaymentsPanel /><Address /></MemoryRouter>)
const openTab = (name) => fireEvent.click(screen.getByRole('button', { name }))
const dialog = () => within(screen.getByRole('alertdialog'))
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const waitingRow = { id: 'p', displayName: 'Chanda Mwale', userId: 'u1', status: 'pending', planId: 'monthly', amountZMW: 50, provider: 'lenco' }
const learner = { id: 'l1', displayName: 'Peggy Sinkala', email: 'peggy@x.zm', role: 'learner' }

describe('PaymentsPanel', () => {
  it('opens on the waiting payments, with their number on the button', async () => {
    fs.getPendingPayments.mockResolvedValue([waitingRow])
    open()
    expect(await screen.findByText('Chanda Mwale')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Waiting (1)' })).toHaveAttribute('aria-pressed', 'true')
    // The first argument is how many rows, never the options: that breaks the read.
    expect(fs.getPendingPayments).toHaveBeenCalledWith(undefined, { throwOnError: true })
  })

  it('opens on the form when nothing waits, and keeps the view in the address', async () => {
    open()
    expect(await screen.findByLabelText('Their email')).toBeInTheDocument()
    openTab('All payments')
    expect(await screen.findByText(/No payment matches/)).toBeInTheDocument()
    expect(address).toBe('/admin/payments?tab=all')
  })

  it('says the read failed instead of "nothing waits"', async () => {
    fs.getPendingPayments.mockRejectedValueOnce(new Error('offline'))
    open()
    expect(await screen.findByText('Could not load the waiting payments')).toBeInTheDocument()
    expect(screen.queryByText(/No payments are waiting/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByText(/No payments are waiting/)).toBeInTheDocument()
  })

  it('has no roles tab: that is the Users page', async () => {
    open()
    expect(await screen.findByRole('link', { name: 'All users' })).toHaveAttribute('href', '/admin/users')
    expect(screen.queryByRole('button', { name: /Roles/ })).toBeNull()
  })

  it('ignores a slow answer for a view the admin has left', async () => {
    let finishAll
    fs.getAllPayments.mockImplementation(() => new Promise((r) => { finishAll = r }))
    fs.getPendingPayments.mockResolvedValue([waitingRow])
    open('/admin/payments?tab=all')
    openTab(/Waiting/)
    await screen.findByText('Chanda Mwale')
    await act(async () => finishAll([{ id: 's', displayName: 'Settled', status: 'successful', planId: 'monthly' }]))
    expect(screen.queryByText('Settled')).toBeNull()
  })

  it('asks before confirming, naming the person, the plan and the price', async () => {
    fs.getPendingPayments.mockResolvedValue([waitingRow])
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }))
    expect(service.adminConfirmPayment).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/Chanda Mwale gets the full Monthly plan \(K50\)/)
    fireEvent.click(dialog().getByRole('button', { name: 'Yes, give the plan' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Done. Chanda Mwale has the Monthly plan.'))
    expect(service.adminConfirmPayment.mock.calls[0][0]).toEqual({ paymentId: 'p', amountReceivedZMW: null })
    expect(screen.getByText('Paid, confirmed by an admin')).toBeInTheDocument()
  })

  it('asks how much arrived when it was the wrong amount', async () => {
    fs.getPendingPayments.mockResolvedValue([{ ...waitingRow, status: 'amount_mismatch', collectedAmount: 15 }])
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Only K15 arrived for a K50 plan')
    const yes = dialog().getByRole('button', { name: 'Yes, give the plan' })
    type(/How much arrived/, '')
    expect(yes).toBeDisabled()
    type(/How much arrived/, '15')
    fireEvent.click(yes)
    await waitFor(() => expect(service.adminConfirmPayment.mock.calls[0][0]).toEqual({ paymentId: 'p', amountReceivedZMW: 15 }))
  })

  it('asks the payment company, and only looks', async () => {
    fs.getPendingPayments.mockResolvedValue([waitingRow])
    checkPayment.mockResolvedValueOnce({ status: 'pending' }).mockResolvedValueOnce({ status: 'successful' })
    open()
    const check = await screen.findByRole('button', { name: 'Check with the payment company' })
    fireEvent.click(check)
    expect(await screen.findByText(/Still waiting/)).toBeInTheDocument()
    await waitFor(() => expect(check).toBeEnabled())
    fireEvent.click(check)
    expect(await screen.findByText("Paid. Chanda Mwale's plan is on.")).toBeInTheDocument()
    expect(service.adminConfirmPayment).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
  })

  it('sends the reason with a rejection', async () => {
    fs.getPendingPayments.mockResolvedValue([waitingRow])
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }))
    type(/Why\?/, 'Paid twice')
    fireEvent.click(dialog().getByRole('button', { name: 'Reject payment' }))
    await waitFor(() => expect(service.adminRejectPayment.mock.calls[0][0]).toEqual({ paymentId: 'p', reason: 'Paid twice' }))
  })
})

describe('all payments', () => {
  const row = (i, more) => ({ id: `r${i}`, displayName: `Person ${i}`, email: `p${i}@x.zm`, status: 'successful', planId: 'monthly', amountZMW: 50, ...more })

  it('searches and filters, and the address remembers both', async () => {
    fs.getAllPayments.mockResolvedValue([row(1), row(2, { status: 'failed', failureReason: 'Insufficient funds' })])
    open('/admin/payments?tab=all&status=failed')
    expect(await screen.findByText('Person 2')).toBeInTheDocument()
    expect(screen.getByText('Not enough money in their account')).toBeInTheDocument()
    expect(screen.queryByText('Person 1')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    type('Find a payment', 'person 1')
    await waitFor(() => expect(address).toContain('q=person+1'))
    expect(screen.queryByText('Person 2')).toBeNull()
  })

  it('looks for a person’s older payments when a whole email is typed, and loads older pages', async () => {
    fs.getAllPayments.mockResolvedValue(Array.from({ length: 200 }, (_, i) => row(i)))
    extra.getPaymentsByEmail.mockResolvedValue([row('old', { email: 'old@x.zm', displayName: 'Old Payer' })])
    open('/admin/payments?q=old@x.zm')
    expect(await screen.findByText('Old Payer')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Load older payments' }))
    await waitFor(() => expect(extra.getOlderPayments.mock.calls[0][0].id).toBe('r199'))
  })
})

describe('giving access by hand', () => {
  async function choose(user, at) {
    fs.findUserByEmail.mockResolvedValue(user)
    open(at)
    type('Their email', user.email)
    await screen.findByTestId('grant-person')
  }

  it('a gift is filed at nothing, asked about first, and its message has no price', async () => {
    await choose(learner, '/admin/payments?tab=grant')
    expect(screen.getByRole('button', { name: 'Give this plan' })).toBeDisabled()
    fireEvent.click(screen.getByLabelText(/Free access/))
    fireEvent.click(screen.getByRole('button', { name: 'Give this plan' }))
    expect(service.adminGrantPremium).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Give Peggy Sinkala the Monthly plan?')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('not counted as income')
    fireEvent.click(dialog().getByRole('button', { name: 'Yes, give access' }))
    const message = await screen.findByText(/free of charge/)
    expect(message).not.toHaveTextContent(/K\d/)
    expect(service.adminGrantPremium.mock.calls[0][0]).toMatchObject({
      uid: 'l1', planId: 'monthly', durationDays: 30, payment: { kind: 'free', amountZMW: 0 },
    })
  })

  it('a payment outside the site carries the amount, which starts at the price', async () => {
    await choose(learner, '/admin/payments?tab=grant')
    fireEvent.click(screen.getByLabelText(/They paid me outside the site/))
    expect(screen.getByLabelText(/How much they paid/)).toHaveValue(50)
    type(/How much they paid/, '45')
    type(/For how many days/, '10')
    fireEvent.click(screen.getByRole('button', { name: 'Give this plan' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Yes, give access' }))
    await waitFor(() => expect(service.adminGrantPremium).toHaveBeenCalled())
    expect(service.adminGrantPremium.mock.calls[0][0]).toMatchObject({ durationDays: 10, payment: { kind: 'paid_outside', amountZMW: 45 } })
  })

  it('offers the plans on sale for the person’s role', async () => {
    await choose({ ...learner, role: 'teacher' }, '/admin/payments?tab=grant')
    const ids = [...screen.getByLabelText('Plan').options].map((o) => o.value)
    expect(ids).toEqual(['pro_monthly', 'pro_yearly', 'max_monthly', 'max_yearly'])
    expect(screen.getByLabelText('Plan')).toHaveValue('pro_monthly')
  })

  it('opens with the person filled in from ?for=, and can end their plan', async () => {
    extra.findUserById.mockResolvedValue({ ...learner, premium: true, subscriptionPlan: 'monthly', subscriptionExpiry: new Date(Date.now() + 5 * 86400000) })
    open('/admin/payments?for=l1')
    expect(await screen.findByTestId('grant-person')).toHaveTextContent('Monthly plan, 5 days left')
    expect(screen.getByLabelText('Their email')).toHaveValue('peggy@x.zm')
    fireEvent.click(screen.getByRole('button', { name: 'End their plan' }))
    expect(service.adminRevokePremium).not.toHaveBeenCalled()
    fireEvent.click(dialog().getByRole('button', { name: 'End their plan' }))
    await waitFor(() => expect(service.adminRevokePremium.mock.calls[0][0]).toEqual({ uid: 'l1' }))
  })

  it('says "could not check" when the lookup fails, never "no account"', async () => {
    fs.findUserByEmail.mockRejectedValue(new Error('offline'))
    open('/admin/payments?tab=grant')
    type('Their email', 'a@x.zm')
    expect(await screen.findByText('Could not check. Try again.')).toBeInTheDocument()
    expect(screen.queryByText(/No account with that email/)).toBeNull()
  })

  it('takes a filled-in number back out when the email changes, but not a typed one', async () => {
    fs.findUserByEmail.mockImplementation(async (email) => (
      email === 'a@x.zm' ? { id: 'a', email, subscriptionPhoneNumber: '0977000001' } : null))
    open('/admin/payments?tab=grant')
    const phone = screen.getByLabelText(/WhatsApp number/)
    type('Their email', 'a@x.zm')
    await waitFor(() => expect(phone.value).toBe('0977000001'))
    type('Their email', 'b@x.zm')
    expect(phone.value).toBe('')
    fireEvent.change(phone, { target: { value: '0966111111' } })
    type('Their email', 'c@x.zm')
    expect(phone.value).toBe('0966111111')
  })
})

describe('Mark as refunded', () => {
  const paidRow = { id: 'p1', displayName: 'Chanda Mwale', userId: 'u1', status: 'successful', planId: 'weekly', amountZMW: 15, provider: 'lenco' }
  const openPaid = async (row = {}) => {
    fs.getAllPayments.mockResolvedValue([{ ...paidRow, ...row }])
    open('/admin/payments?tab=all')
    await screen.findByText('Chanda Mwale')
  }
  const press = (name) => fireEvent.click(screen.getByRole('button', { name }))

  it('starts at what arrived, needs a reason, says no money is sent, and leaves the plan alone', async () => {
    service.adminRefundPayment.mockResolvedValueOnce({ data: { ok: true, refund: { accessEnded: false }, planProblem: null } })
    await openPaid({ amountZMW: 50, amountReceivedZMW: 15 })
    press('Mark as refunded')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('This does not send any money.')
    expect(screen.getByLabelText(/How much did you give back/)).toHaveValue(15)
    expect(screen.getByRole('checkbox', { name: /End their plan now/ })).not.toBeChecked()
    const go = dialog().getByRole('button', { name: 'Mark as refunded' })
    expect(go).toBeDisabled()
    type(/^Why/, 'Paid twice')
    for (const wrong of ['16', '0', '']) {
      type(/How much did you give back/, wrong)
      expect(go).toBeDisabled()
    }
    type(/How much did you give back/, '15')
    fireEvent.click(go)
    await waitFor(() => expect(service.adminRefundPayment).toHaveBeenCalledWith({ paymentId: 'p1', amountZMW: 15, reason: 'Paid twice', endPlan: false }))
    const note = await screen.findByTestId('refund-note')
    expect(note).toHaveTextContent(/^Refunded K15 on \d{1,2} \w{3}, by youWhy: Paid twice$/)
    expect(within(screen.getByTestId('payment-card')).getByText('Refunded')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as refunded' })).not.toBeInTheDocument()
  })

  it('keeps on the card why a plan was left on', async () => {
    service.adminRefundPayment.mockResolvedValueOnce({ data: { ok: true, refund: { accessEnded: false }, planProblem: 'Their plan now comes from another payment, so it was left on.' } })
    await openPaid()
    press('Mark as refunded')
    type(/^Why/, 'Wrong account')
    fireEvent.click(screen.getByRole('checkbox', { name: /End their plan now/ }))
    fireEvent.click(dialog().getByRole('button', { name: 'Mark as refunded' }))
    expect(await within(screen.getByTestId('payment-card')).findByRole('status')).toHaveTextContent('it was left on')
    expect(service.adminRefundPayment.mock.calls[0][0].endPlan).toBe(true)
    expect(screen.getByTestId('refund-note')).not.toHaveTextContent('plan was ended')
  })

  it('sends a Google Play refund to Google Play', async () => {
    await openPaid({ provider: 'google_play' })
    press('Mark as refunded')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('The refund itself is made in Google Play.')
  })

  it('names the admin who wrote it down', async () => {
    extra.findUserById.mockResolvedValue({ id: 'other', displayName: 'Mutinta Zulu' })
    await openPaid({ refund: { amountZMW: 5, reason: 'Half a week', by: 'other', at: new Date('2026-12-24T09:00:00Z'), accessEnded: true } })
    expect(await screen.findByText(/^Refunded K5 on 24 Dec.*, by Mutinta Zulu$/)).toBeInTheDocument()
    expect(screen.getByTestId('refund-note')).toHaveTextContent('Their plan was ended too.')
    expect(within(screen.getByTestId('payment-card')).getByText('Part refunded')).toBeInTheDocument()
  })

  it.each([
    ['free access', { status: 'confirmed', provider: 'manual_grant', source: 'admin_grant', amountZMW: 0 }],
    ['a rejected payment', { status: 'rejected' }],
    ['a waiting payment', { status: 'pending' }],
    ['a payment Google Play took back', { status: 'refunded', provider: 'google_play', refundedAt: new Date() }],
  ])('is not offered on %s', async (_, row) => {
    await openPaid(row)
    expect(screen.queryByRole('button', { name: 'Mark as refunded' })).not.toBeInTheDocument()
  })
})

describe('sales', () => {
  it('counts what was kept in the total of the file', async () => {
    extra.getConfirmedPaymentsBetween.mockResolvedValue([
      { id: 'a', confirmedAt: new Date(), amountZMW: 50 }, { id: 'b', confirmedAt: new Date(), amountZMW: 50, refund: { amountZMW: 20 } },
    ])
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    open('/admin/payments?tab=grant')
    fireEvent.click(await screen.findByRole('button', { name: 'Download' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/2 sales, K80/)))
    click.mockRestore()
  })

  it('exports every sale of the chosen month', async () => {
    extra.getConfirmedPaymentsBetween.mockResolvedValue(Array.from({ length: 25 }, (_, i) => ({ id: `p${i}`, confirmedAt: new Date(), amountZMW: 50 })))
    let blob
    URL.createObjectURL = vi.fn((b) => { blob = b; return 'blob:x' })
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    open('/admin/payments?tab=grant')
    fireEvent.click(await screen.findByRole('button', { name: 'Download' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    const text = await new Promise((resolve) => {
      const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsText(blob)
    })
    expect(text.trim().split('\n')).toHaveLength(26)
    expect(toast.success.mock.calls[0][0]).toMatch(/25 sales, K1,250/)
    click.mockRestore()
  })

  it('names who a reminder run did not reach, and why', async () => {
    sendExpiryReminders.mockResolvedValue({ status: 'ok', sent: 1, results: [{ uid: 'a', name: 'A', status: 'sent' }, { uid: 'b', name: 'Grace Banda', status: 'skipped', reason: 'no-phone' }] })
    open('/admin/payments?tab=grant')
    fireEvent.click(await screen.findByRole('button', { name: 'Send reminders' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Send reminders' }))
    expect(await screen.findByText('Grace Banda')).toBeInTheDocument()
    expect(screen.getByText('No phone number we can use')).toBeInTheDocument()
  })

  it('compares yesterday with the same weekday a week earlier', async () => {
    // today-8 K100, today-6 K999 (the day it used to compare with), yesterday K150.
    fs.getRevenueByDay.mockResolvedValue([
      day(-8, 100), day(-7, 0), day(-6, 999), day(-5, 0), day(-4, 0), day(-3, 0), day(-2, 0), day(-1, 150), day(0, 0),
    ])
    open('/admin/payments?tab=grant')
    expect(await screen.findByText(/50% more than the same day the week before/)).toBeInTheDocument()
    expect(fs.getRevenueByDay.mock.calls[0][0]).toBe(9)
    expect(screen.getByRole('list', { name: /Daily/ }).children).toHaveLength(7)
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
