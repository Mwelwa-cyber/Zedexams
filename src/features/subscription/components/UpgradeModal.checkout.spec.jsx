import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { handleBackPress, __resetBackHandlers } from '../../../shared/utils/backHandlerCore'
import UpgradeModal from './UpgradeModal'
import { getUpgradeQuote, initiateLencoPayment, pollLencoStatus } from '../../../utils/lenco'
import { resolveInvoicePdfUrl } from '../../../utils/invoices'
import { capture } from '../../../utils/analytics'
import { peekPremiumAction, rememberPremiumAction } from '../lib/pendingPremiumAction'

// The success screen navigates back to the interrupted studio — mock the
// router hooks so the spec doesn't need a <Router> around every render.
const navigateSpy = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigateSpy,
  useLocation: () => ({ pathname: '/pricing', search: '' }),
}))
// utils/invoices imports firebase/config — stub the receipt-URL resolver.
vi.mock('../../../utils/invoices', () => ({ resolveInvoicePdfUrl: vi.fn(async () => null) }))

// Behaviour contract of the Lenco checkout step (Phase 3 payment-window
// redesign): the server quote drives the displayed amount, Pay stays disabled
// until a valid number + supported network, the number formats as you type,
// the initiation payload carries bare digits + the displayed amount, and a
// server 'quote-changed' rejection refreshes the price instead of failing.

vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../utils/runtime', () => ({ isNativePlatform: vi.fn(() => false) }))
// A real role matters here: an unroled profile is treated as a minor (see
// resolveAgeBand), which would put the parent-pays wording on a teacher's form.
const mockAuth = vi.hoisted(() => ({
  profile: { role: 'teacher', email: 'teacher@example.zm' },
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    userProfile: mockAuth.profile,
    currentUser: { uid: 'u1', email: 'teacher@example.zm' },
  }),
}))
vi.mock('../../../contexts/DataSaverContext', () => ({
  useDataSaver: () => ({ dataSaver: true }),
}))

// utils/lenco imports firebase/config, so the module is mocked wholesale —
// the pure phone/operator helpers are reimplemented verbatim (same ZICTA
// prefixes as the real module) and the callables become spies.
vi.mock('../../../utils/lenco', () => {
  const OPERATORS = [
    { id: 'mtn', label: 'MTN MoMo', prefixes: ['096', '076'] },
    { id: 'airtel', label: 'Airtel Money', prefixes: ['097', '077'] },
    { id: 'zamtel', label: 'Zamtel Kwacha', prefixes: ['095', '075'] },
  ]
  const nat = (p) => {
    let d = String(p || '').replace(/\D/g, '')
    if (d.startsWith('260')) d = d.slice(3)
    if (d.length === 9 && /^[79]/.test(d)) d = '0' + d
    return d.length === 10 && d.startsWith('0') ? d : ''
  }
  const detectOperator = (p) => {
    const n = nat(p)
    if (!n) return null
    const prefix = n.slice(0, 3)
    return OPERATORS.find((o) => o.prefixes.includes(prefix))?.id || null
  }
  return {
    OPERATORS,
    TERMINAL_STATUSES: ['successful', 'failed'],
    PAY_OFFLINE_STATUS: 'pay-offline',
    detectOperator,
    looksLikeZambianPhone: (p) => nat(p) !== '',
    resolveOperator: ({ phone, operator, operatorTouched } = {}) =>
      (operatorTouched ? operator || '' : detectOperator(phone) || operator || ''),
    getUpgradeQuote: vi.fn(),
    initiateLencoPayment: vi.fn(),
    submitLencoOtp: vi.fn(),
    pollLencoStatus: vi.fn(async () => 'pending'),
    recoverMyPendingPayments: vi.fn(),
  }
})

const QUOTE = {
  planId: 'pro_monthly',
  currency: 'ZMW',
  amountZMW: 59,
  fullPriceZMW: 59,
  isUpgrade: false,
  daysRemaining: 0,
  renewalDate: '2026-08-12T00:00:00.000Z',
  quotedAt: '2026-07-13T12:00:00.000Z',
}

function openCheckout() {
  render(
    <UpgradeModal
      portal="teacher"
      planIds={['pro_monthly', 'pro_yearly']}
      defaultPlanId="pro_monthly"
      onClose={vi.fn()}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: /^Continue with / }))
}

const phoneInput = () => screen.getByPlaceholderText('097 123 4567')
const payButton = () => screen.getByRole('button', { name: /Pay K\d+/ })

describe('Lenco checkout step', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    mockAuth.profile = { role: 'teacher', email: 'teacher@example.zm' }
    getUpgradeQuote.mockResolvedValue({ ...QUOTE })
  })

  it('fetches the server quote on entry and shows the confirmed renewal date', async () => {
    openCheckout()
    expect(getUpgradeQuote).toHaveBeenCalledWith('pro_monthly')
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
  })

  it('shows a price-confirmation state while the quote loads and a retry on failure', async () => {
    let reject
    getUpgradeQuote.mockImplementation(() => new Promise((_, rej) => { reject = rej }))
    openCheckout()
    expect(screen.getByText(/Confirming price…/)).toBeInTheDocument()
    reject(new Error('offline'))
    await waitFor(() => expect(screen.getByText(/could not confirm the price/i)).toBeInTheDocument())
    // Retry refetches
    getUpgradeQuote.mockResolvedValue({ ...QUOTE })
    fireEvent.click(screen.getByRole('button', { name: /Try again/i }))
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
  })

  it('formats the number as you type and detects the network', async () => {
    openCheckout()
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    expect(phoneInput().value).toBe('0977 740 465')
    expect(screen.getByText('Airtel Money')).toBeInTheDocument()
  })

  it('keeps Pay disabled until the number is valid and a network is resolved', async () => {
    openCheckout()
    await waitFor(() => expect(getUpgradeQuote).toHaveBeenCalled())
    expect(payButton()).toBeDisabled()
    fireEvent.change(phoneInput(), { target: { value: '0123' } })
    expect(payButton()).toBeDisabled()
    expect(screen.getByText(/Enter a valid Zambian mobile number/)).toBeInTheDocument()
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    expect(payButton()).not.toBeDisabled()
  })

  it('submits bare digits, the operator and the displayed amount', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pending' })
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '+260 977 740 465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(initiateLencoPayment).toHaveBeenCalledWith({
      planId: 'pro_monthly',
      method: 'mobile_money',
      phone: '0977740465',
      operator: 'airtel',
      expectedAmountZMW: 59,
    }))
  })

  it('recovers from a quote-changed rejection: new amount + notice, no failure screen', async () => {
    const err = new Error('The amount for this purchase has changed.')
    err.details = { code: 'quote-changed', amountZMW: 64, fullPriceZMW: 64, isUpgrade: false, daysRemaining: 0, renewalDate: '2026-08-12T00:00:00.000Z' }
    initiateLencoPayment.mockRejectedValue(err)
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText(/amount has been updated/i)).toBeInTheDocument())
    // Amount refreshed, checkout still usable — not the failed screen.
    expect(screen.getByRole('button', { name: /Pay K64/ })).toBeInTheDocument()
    expect(screen.queryByText(/Payment not completed/)).toBeNull()
    expect(capture).toHaveBeenCalledWith('lenco_quote_changed', { planId: 'pro_monthly' })
  })

  it('a start with no clear answer is "not sure", never "failed", and Check again asks once more', async () => {
    initiateLencoPayment.mockRejectedValueOnce(Object.assign(new Error('Service unavailable [503]'), { code: 'functions/unavailable' }))
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    expect(await screen.findByText('We are not sure your payment started')).toBeInTheDocument()
    expect(screen.queryByText(/Payment not completed/)).toBeNull()
    expect(screen.queryByText(/503/)).toBeNull()
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pending' })
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    await waitFor(() => expect(initiateLencoPayment).toHaveBeenCalledTimes(2))
    // Only the second one asks the server to look for the first payment, and
    // says how long ago that was: a plain retry is a new payment after a while.
    expect(initiateLencoPayment.mock.calls[0][0]).not.toHaveProperty('checkAgain')
    expect(initiateLencoPayment.mock.calls[1][0]).toMatchObject({ checkAgain: true, startedAgoMs: expect.any(Number) })
  })

  it('ignores a double-click on Pay: exactly one initiation request', async () => {
    let resolveInitiate
    initiateLencoPayment.mockImplementation(() => new Promise((res) => { resolveInitiate = res }))
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    const btn = payButton()
    fireEvent.click(btn)
    fireEvent.click(btn) // second tap while the first is in flight
    expect(initiateLencoPayment).toHaveBeenCalledTimes(1)
    // The button reflects the in-flight state and is disabled.
    expect(screen.getByRole('button', { name: /Starting…/ })).toBeDisabled()
    resolveInitiate({ paymentId: 'p1', status: 'pending' })
  })

  it('shows success (not a second charge) when the server reports already-paid', async () => {
    initiateLencoPayment.mockResolvedValue({
      paymentId: 'p0',
      status: 'successful',
      reused: true,
      alreadyPaid: true,
      amountZMW: 59,
    })
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText(/Payment successful!/)).toBeInTheDocument())
  })

  it('flags an unsupported prefix, offers no manual network choice and keeps Pay disabled', async () => {
    openCheckout()
    await waitFor(() => expect(getUpgradeQuote).toHaveBeenCalled())
    fireEvent.change(phoneInput(), { target: { value: '0881234567' } })
    expect(screen.getByText(/could not detect Airtel, MTN or Zamtel/i)).toBeInTheDocument()
    expect(payButton()).toBeDisabled()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('shows Check your phone (reference, network, amount) while the prompt is pending', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pending' })
    pollLencoStatus.mockImplementation(() => new Promise(() => {})) // prompt stays live
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText('Check your phone')).toBeInTheDocument())
    expect(screen.getByText('0977 740 465')).toBeInTheDocument()
    expect(screen.getByText('p1')).toBeInTheDocument()
    expect(screen.getByText('Airtel Money')).toBeInTheDocument()
    expect(screen.getByText('K59', { selector: 'dd' })).toBeInTheDocument()
    expect(pollLencoStatus).toHaveBeenCalledWith('p1', expect.anything())
    // "I have approved" advances to the verifying view — verification itself
    // stays automatic (the poll keeps running).
    fireEvent.click(screen.getByRole('button', { name: 'I have approved' }))
    expect(screen.getByText('Verifying your payment')).toBeInTheDocument()
    expect(screen.getByText(/do not close this window/i)).toBeInTheDocument()
  })

  it('shows the pay-offline screen (not "Check your phone") when the network never pushes a prompt', async () => {
    initiateLencoPayment.mockResolvedValue({
      paymentId: 'p1',
      status: 'pay-offline',
      message: 'Dial *115# and choose Pay Bill, then enter merchant code 4521.',
    })
    pollLencoStatus.mockImplementation(() => new Promise(() => {})) // still pending
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText('Complete the payment on your phone')).toBeInTheDocument())
    expect(screen.getByText(/Dial \*115# and choose Pay Bill/)).toBeInTheDocument()
    expect(screen.queryByText('Check your phone')).toBeNull()
  })

  it('picks up a pay-offline status reported later, from the poll', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pending' })
    let tick
    pollLencoStatus.mockImplementation((_ref, { onTick }) => {
      tick = onTick
      return new Promise(() => {})
    })
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText('Check your phone')).toBeInTheDocument())
    tick('pay-offline', 1, { message: 'Open the Airtel Money app and approve the pending request.' })
    await waitFor(() => expect(screen.getByText('Complete the payment on your phone')).toBeInTheDocument())
    expect(screen.getByText(/Open the Airtel Money app/)).toBeInTheDocument()
  })

  it('times out into "still waiting" and re-checks the SAME transaction only', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pending' })
    pollLencoStatus.mockResolvedValue('pending') // poll window elapses
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText(/still waiting for confirmation/i)).toBeInTheDocument())
    expect(screen.getByText(/Do not make another payment yet/)).toBeInTheDocument()
    pollLencoStatus.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Check payment status' }))
    await waitFor(() => expect(pollLencoStatus).toHaveBeenCalledWith('p1', expect.anything()))
    // Re-check polls the existing reference — no new initiation.
    expect(initiateLencoPayment).toHaveBeenCalledTimes(1)
  })

  it('failed payment offers Try again, a different number, and Cancel — work preserved', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pending' })
    pollLencoStatus.mockResolvedValue('failed')
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText('Payment was unsuccessful')).toBeInTheDocument())
    expect(screen.getByText(/provider did not confirm the payment/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use a different number' }))
    // Back on the form with the number cleared, ready for a new attempt.
    expect(phoneInput().value).toBe('')
    expect(screen.getByRole('button', { name: /Pay K59/ })).toBeDisabled()
  })

  it('cancelling a pending payment warns first, then closes without a new charge', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pending' })
    pollLencoStatus.mockImplementation(() => new Promise(() => {}))
    const onClose = vi.fn()
    render(
      <UpgradeModal portal="teacher" planIds={['pro_monthly']} defaultPlanId="pro_monthly" onClose={onClose} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Continue with / }))
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText('Check your phone')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Cancel payment' }))
    expect(screen.getByText(/will not automatically reverse a payment already approved/)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel payment' })) // confirm
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(initiateLencoPayment).toHaveBeenCalledTimes(1)
    expect(capture).toHaveBeenCalledWith('lenco_payment_cancelled', { planId: 'pro_monthly', via: 'pending-screen' })
  })

  it('success screen shows plan, amount, date, masked number and receipt confirmation', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'successful' })
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText(/Payment successful!/)).toBeInTheDocument())
    expect(screen.getByText(/Your ZedExams subscription is now active — Pro · Monthly plan/)).toBeInTheDocument()
    expect(screen.getByText(/work has been preserved/)).toBeInTheDocument()
    expect(screen.getByText('K59', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('12 August 2026')).toBeInTheDocument()
    // Full number never shown on the receipt view — middle digits masked.
    expect(screen.getByText('0977 ••• 465')).toBeInTheDocument()
    expect(screen.getByText(/Receipt sent to/)).toBeInTheDocument()
    expect(screen.getByText('teacher@example.zm')).toBeInTheDocument()
  })

  it('Continue to my work returns to the interrupted studio and marks the action paid', async () => {
    rememberPremiumAction({ sourceRoute: '/teacher/generate/worksheet', tool: 'worksheet', reason: 'monthly-limit' })
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'successful' })
    const onClose = vi.fn()
    render(
      <UpgradeModal portal="teacher" planIds={['pro_monthly']} defaultPlanId="pro_monthly" onClose={onClose} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Continue with / }))
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText(/Payment successful!/)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Continue to my work' }))
    expect(navigateSpy).toHaveBeenCalledWith('/teacher/generate/worksheet')
    expect(onClose).toHaveBeenCalledTimes(1)
    // The record survives as 'paid' so the studio's continuation card can
    // offer the next step — that card (not the checkout) consumes it.
    expect(peekPremiumAction()).toMatchObject({ status: 'paid', tool: 'worksheet' })
    expect(capture).toHaveBeenCalledWith('paywall_return_to_work', {
      tool: 'worksheet',
      reason: 'monthly-limit',
      navigated: true,
    })
  })

  it('Continue with no pending action just closes in place (studio still mounted behind)', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'successful' })
    const onClose = vi.fn()
    render(
      <UpgradeModal portal="teacher" planIds={['pro_monthly']} defaultPlanId="pro_monthly" onClose={onClose} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Continue with / }))
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText(/Payment successful!/)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Continue to my work' }))
    expect(navigateSpy).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('View receipt opens the PDF when ready, or explains it is on its way', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'successful' })
    openCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await waitFor(() => expect(screen.getByText(/Payment successful!/)).toBeInTheDocument())
    // Not generated yet → reassurance, no crash.
    resolveInvoicePdfUrl.mockResolvedValueOnce(null)
    fireEvent.click(screen.getByRole('button', { name: 'View receipt' }))
    await waitFor(() => expect(screen.getByText(/still being prepared/)).toBeInTheDocument())
    // Ready → opens in a new tab from the owner-scoped Storage path.
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    resolveInvoicePdfUrl.mockResolvedValueOnce('https://storage.example/receipt.pdf')
    fireEvent.click(screen.getByRole('button', { name: 'View receipt' }))
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith('https://storage.example/receipt.pdf', '_blank', 'noopener'))
    expect(resolveInvoicePdfUrl).toHaveBeenCalledWith('invoices/u1/p1.pdf')
    openSpy.mockRestore()
  })

  it('captures number-entered and network-detected funnel events without the number', async () => {
    openCheckout()
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    await waitFor(() => expect(capture).toHaveBeenCalledWith('lenco_number_entered', { planId: 'pro_monthly' }))
    expect(capture).toHaveBeenCalledWith('lenco_network_detected', { planId: 'pro_monthly', operator: 'airtel' })
    const payloads = capture.mock.calls.map(([, props]) => JSON.stringify(props || {}))
    expect(payloads.some((p) => p.includes('0977'))).toBe(false)
  })
})

describe('Lenco checkout step — an under-18 learner pays with a parent\'s number', () => {
  const MONTHLY_QUOTE = { ...QUOTE, planId: 'monthly', amountZMW: 50, fullPriceZMW: 50 }

  function openLearnerCheckout() {
    render(
      <UpgradeModal
        portal="learner"
        planIds={['weekly', 'monthly']}
        defaultPlanId="monthly"
        onClose={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Continue with / }))
    // An under-18 learner meets the parent step before the payment form.
    const here = screen.queryByRole('button', { name: /parent or guardian is here/i })
    if (here) fireEvent.click(here)
  }

  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    mockAuth.profile = { role: 'learner', isMinor: true, email: 'chanda@example.zm' }
    getUpgradeQuote.mockResolvedValue({ ...MONTHLY_QUOTE })
  })

  it('does not call one plan on its own the most popular, or cheaper than a plan it does not show', () => {
    const { unmount } = render(<MemoryRouter><UpgradeModal portal="learner" planIds={['monthly']} defaultPlanId="monthly" onClose={vi.fn()} /></MemoryRouter>)
    expect(document.body.textContent).not.toMatch(/most popular|vs weekly/i)
    expect(screen.getByRole('link', { name: 'Other plans' })).toHaveAttribute('href', '/pricing#learner-plans')
    unmount()
    render(<UpgradeModal portal="learner" planIds={['weekly', 'monthly']} defaultPlanId="monthly" onClose={vi.fn()} />)
    expect(document.body.textContent).toMatch(/most popular/i)
    expect(screen.queryByRole('link', { name: 'Other plans' })).toBeNull()
  })

  it('lists only the past papers for a learner whose grade is not open', () => {
    const show = () => render(<UpgradeModal portal="learner" planIds={['weekly', 'monthly']} defaultPlanId="monthly" onClose={vi.fn()} />)
    const { unmount } = show()
    expect(screen.getByText('Every note, right to the end')).toBeInTheDocument()
    unmount()
    mockAuth.profile = { ...mockAuth.profile, grade: 5 }
    show()
    expect(screen.getByText('All the questions in every past paper quiz')).toBeInTheDocument()
    expect(screen.queryByText('Every note, right to the end')).toBeNull()
    expect(document.body.textContent).not.toMatch(/for your grade/)
  })

  it('shows a parent step with plan, amount and duration before any payment form', async () => {
    render(
      <UpgradeModal portal="learner" planIds={['weekly', 'monthly']} defaultPlanId="monthly" onClose={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Continue with / }))
    expect(screen.getByText(/Ask your parent or guardian to help you complete this payment/i)).toBeInTheDocument()
    expect(screen.getByText('K50')).toBeInTheDocument()
    // No number field and no quote request yet: nothing can be charged from here.
    expect(screen.queryByLabelText(/mobile money/i)).toBeNull()
    expect(getUpgradeQuote).not.toHaveBeenCalled()
    // A click-through is a prompt, not verification — it is never described as proof.
    expect(screen.queryByText(/verified/i)).toBeNull()
  })

  it('names the picked plan on the one button, and shows which plan is picked', () => {
    render(<UpgradeModal portal="learner" planIds={['weekly', 'monthly']} defaultPlanId="monthly" onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Continue with Monthly, K50' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: /^Weekly/ }))
    expect(screen.getByRole('button', { name: /^Weekly/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Continue with Weekly, K15' })).toBeEnabled()
  })

  it('Escape goes one step back, and closes only from the first step', async () => {
    const onClose = vi.fn()
    render(<UpgradeModal portal="learner" planIds={['weekly', 'monthly']} defaultPlanId="monthly" onClose={onClose} />)
    const escape = () => fireEvent.keyDown(document.activeElement || document.body, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: /^Continue with / }))
    fireEvent.click(screen.getByRole('button', { name: /parent or guardian is here/i }))
    expect(phoneInput()).toBeInTheDocument()
    escape()
    expect(screen.getByText('Ask a parent or guardian')).toBeInTheDocument()
    escape()
    expect(screen.getByRole('button', { name: /^Continue with / })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    escape()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('the phone’s Back does the same, one press at a time', () => {
    const onClose = vi.fn()
    render(<UpgradeModal portal="learner" planIds={['weekly', 'monthly']} defaultPlanId="monthly" onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: /^Continue with / }))
    fireEvent.click(screen.getByRole('button', { name: /parent or guardian is here/i }))
    act(() => { handleBackPress() })
    expect(screen.getByText('Ask a parent or guardian')).toBeInTheDocument()
    act(() => { handleBackPress() })
    expect(screen.getByRole('button', { name: /^Continue with / })).toBeInTheDocument()
    act(() => { handleBackPress() })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('a day pass is 24 hours, never "1 days"', async () => {
    render(<UpgradeModal portal="learner" planIds={['day_pass', 'monthly']} defaultPlanId="day_pass" onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^Continue with / }))
    expect(screen.getByText('24 hours')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /parent or guardian is here/i }))
    expect(screen.getByText(/24 hours of full access/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/1 days/)
  })

  it('says the number is the parent\'s and that the parent approves the prompt', async () => {
    openLearnerCheckout()
    await waitFor(() => expect(getUpgradeQuote).toHaveBeenCalledWith('monthly'))
    expect(screen.getByText('Parent’s mobile money number')).toBeInTheDocument()
    expect(screen.getByText('Pay with your parent’s mobile money')).toBeInTheDocument()
    expect(screen.getByText(/Your parent will get a prompt on their phone/)).toBeInTheDocument()
    expect(screen.queryByText('Mobile money number')).toBeNull()
  })

  it('sends the SAME payload as any other payment — the parent\'s number is just the phone', async () => {
    // The server needs nothing new: the learner is the payer on their own
    // account and `phone` is whichever number should receive the prompt. If
    // this ever gains a beneficiary or guardian field, the server's
    // authorisation path has been changed and that needs its own review.
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pending' })
    pollLencoStatus.mockImplementation(() => new Promise(() => {}))
    openLearnerCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(screen.getByRole('button', { name: /Pay K50/ }))
    await waitFor(() => expect(initiateLencoPayment).toHaveBeenCalledWith({
      planId: 'monthly',
      method: 'mobile_money',
      phone: '0977740465',
      operator: 'airtel',
      expectedAmountZMW: 50,
    }))
  })

  it('tells the learner to ask their parent, not to look at their own phone', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pending' })
    pollLencoStatus.mockImplementation(() => new Promise(() => {}))
    openLearnerCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(screen.getByRole('button', { name: /Pay K50/ }))
    await waitFor(() => expect(screen.getByText('Ask your parent to check their phone')).toBeInTheDocument())
    expect(screen.queryByText('Check your phone')).toBeNull()
    expect(screen.getByText('0977 740 465')).toBeInTheDocument()
  })

  it('names the parent\'s phone on the pay-offline screen too', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pay-offline', message: 'Dial *115#.' })
    pollLencoStatus.mockImplementation(() => new Promise(() => {}))
    openLearnerCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(screen.getByRole('button', { name: /Pay K50/ }))
    await waitFor(() => expect(screen.getByText('Your parent completes the payment on their phone')).toBeInTheDocument())
  })

  it('shows the server\'s own words when it refuses an unapproved minor, and blocks Pay', async () => {
    // `assertLearnerCapability` refuses getUpgradeQuote for an under-18 learner
    // whose guardian has not approved the account. The message is written for
    // the child; "We could not confirm the price. Try again" would be a lie
    // with a button that can never work.
    const refusal = Object.assign(
      new Error('Ask your parent or guardian to check their messages and approve your account.'),
      { code: 'functions/permission-denied' },
    )
    getUpgradeQuote.mockRejectedValue(refusal)
    openLearnerCheckout()
    await waitFor(() => expect(screen.getByText(/approve your account/i)).toBeInTheDocument())
    expect(screen.queryByText(/could not confirm the price/i)).toBeNull()
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    expect(screen.getByRole('button', { name: /Pay K\d+/ })).toBeDisabled()
    expect(initiateLencoPayment).not.toHaveBeenCalled()
  })

  it('a quote failure that is NOT a refusal still reads as a price problem with a retry', async () => {
    getUpgradeQuote.mockRejectedValue(Object.assign(new Error('boom'), { code: 'functions/unavailable' }))
    openLearnerCheckout()
    await waitFor(() => expect(screen.getByText(/could not confirm the price/i)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Try again/i })).toBeInTheDocument()
  })

  it('shows the server\'s refusal if Pay itself is refused', async () => {
    initiateLencoPayment.mockRejectedValue(Object.assign(
      new Error('Ask your parent or guardian to check their messages and approve your account.'),
      { code: 'functions/permission-denied' },
    ))
    openLearnerCheckout()
    await waitFor(() => expect(screen.getByText(/until 12 August 2026/)).toBeInTheDocument())
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(screen.getByRole('button', { name: /Pay K50/ }))
    await waitFor(() => expect(screen.getByText(/approve your account/i)).toBeInTheDocument())
    expect(screen.queryByText(/don.t have permission/i)).toBeNull()
  })

  it('an adult learner is NOT told to ask a parent', async () => {
    mockAuth.profile = { role: 'learner', isMinor: false, email: 'adult@example.zm' }
    openLearnerCheckout()
    await waitFor(() => expect(getUpgradeQuote).toHaveBeenCalled())
    expect(screen.getByText('Mobile money number')).toBeInTheDocument()
    expect(screen.queryByText(/parent/i)).toBeNull()
  })

  it('a teacher is NOT told to ask a parent', async () => {
    mockAuth.profile = { role: 'teacher', email: 'teacher@example.zm' }
    openCheckout()
    await waitFor(() => expect(getUpgradeQuote).toHaveBeenCalled())
    expect(screen.getByText('Mobile money number')).toBeInTheDocument()
    expect(screen.queryByText(/parent/i)).toBeNull()
  })
})

describe('Escape and Android back', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    __resetBackHandlers()
    mockAuth.profile = { role: 'teacher', email: 'teacher@example.zm' }
    getUpgradeQuote.mockResolvedValue({ ...QUOTE })
  })

  function open() {
    const onClose = vi.fn()
    render(<UpgradeModal portal="teacher" planIds={['pro_monthly']} defaultPlanId="pro_monthly" onClose={onClose} />)
    return onClose
  }

  it('back closes the window instead of leaving the page', () => {
    const onClose = open()
    expect(handleBackPress()).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('asks before leaving a running payment, on every press', async () => {
    initiateLencoPayment.mockResolvedValue({ paymentId: 'p1', status: 'pending' })
    pollLencoStatus.mockImplementation(() => new Promise(() => {}))
    const onClose = open()
    fireEvent.click(screen.getByRole('button', { name: /^Continue with / }))
    fireEvent.change(phoneInput(), { target: { value: '0977740465' } })
    fireEvent.click(payButton())
    await screen.findByText('Check your phone')

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByText('Leave this payment?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep waiting' }))
    expect(screen.queryByText('Leave this payment?')).toBeNull()

    act(() => { expect(handleBackPress()).toBe(true) })
    expect(screen.getByText('Leave this payment?')).toBeInTheDocument()
    act(() => { expect(handleBackPress()).toBe(true) })
    expect(screen.queryByText('Leave this payment?')).toBeNull()
    act(() => { expect(handleBackPress()).toBe(true) })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
