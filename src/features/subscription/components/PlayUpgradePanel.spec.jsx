import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PlayUpgradePanel from './PlayUpgradePanel'
import { handleBackPress, __resetBackHandlers } from '../../../shared/utils/backHandlerCore'
import {
  fetchPlayProducts,
  purchasePlayProduct,
  verifyPlayPurchases,
  restorePlayPlan,
  openPlaySubscriptionManagement,
} from '../../../utils/playBilling'

// The plugin wrapper is the only file importing @capgo/native-purchases —
// mock it wholesale so no Capacitor code loads in jsdom. What an error MEANS
// (playBillingErrors.js) is the real module: the panel is only as honest as it.
vi.mock('../../../utils/playBilling', () => ({
  fetchPlayProducts: vi.fn(),
  purchasePlayProduct: vi.fn(),
  verifyPlayPurchases: vi.fn(),
  restorePlayPlan: vi.fn(),
  openPlaySubscriptionManagement: vi.fn(),
}))
vi.mock('../../../utils/playBillingRestore', () => ({ noteUnsettledPlayPurchase: vi.fn() }))
import { noteUnsettledPlayPurchase } from '../../../utils/playBillingRestore'
vi.mock('../../../utils/lenco', () => ({ getUpgradeQuote: vi.fn() }))
import { getUpgradeQuote } from '../../../utils/lenco'
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
import { capture } from '../../../utils/analytics'

let mockProfile = null
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: mockProfile, currentUser: { uid: 'u1' } }),
}))

const FUTURE = new Date(Date.now() + 20 * 24 * 3600 * 1000).toISOString()

const PRODUCTS = [
  { planId: 'weekly', productId: 'learner_premium_weekly', priceString: '$0.99', price: 0.99, title: 'Weekly' },
  { planId: 'monthly', productId: 'learner_premium_monthly', priceString: '$2.99', price: 2.99, title: 'Monthly' },
]

function freeLearner() {
  return { role: 'learner', subscriptionPlan: 'free' }
}
function activePlayLearner() {
  return {
    role: 'learner',
    premium: true,
    subscriptionStatus: 'active',
    subscriptionPlan: 'monthly',
    subscriptionExpiry: FUTURE,
    subscriptionProvider: 'google_play',
    googlePlayProductId: 'learner_premium_monthly',
    googlePlayAutoRenewing: true,
  }
}

// What the plugin really rejects with: always this message, the reason in `code`.
const playRefusal = (code) => Object.assign(new Error('Purchase is not purchased'), { code })
const buyButton = () => screen.findByRole('button', { name: /Subscribe with Google Play/i })

function renderPanel(props = {}) {
  return render(
    <PlayUpgradePanel
      onClose={() => {}}
      portal="learner"
      planIds={['weekly', 'monthly']}
      defaultPlanId="monthly"
      {...props}
    />
  )
}

describe('PlayUpgradePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockProfile = freeLearner()
    fetchPlayProducts.mockResolvedValue(PRODUCTS)
    getUpgradeQuote.mockResolvedValue({ planId: 'monthly' })
  })

  it('Android back closes the panel', async () => {
    __resetBackHandlers()
    const onClose = vi.fn()
    renderPanel({ onClose })
    await screen.findByText('$2.99')
    expect(handleBackPress()).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('lists only the past papers for a learner whose grade is not open', async () => {
    mockProfile = { ...freeLearner(), grade: 5 }
    renderPanel()
    expect(await screen.findByText('All the questions in every past paper quiz')).toBeInTheDocument()
    expect(screen.queryByText('Every note, right to the end')).toBeNull()
    expect(document.body.textContent).not.toMatch(/for your grade/)
  })

  it('renders Google Play store prices, never the ZMW web prices', async () => {
    renderPanel()
    expect(await screen.findByText('$2.99')).toBeInTheDocument()
    expect(screen.getByText('$0.99')).toBeInTheDocument()
    // How often Google charges, on the card and again above the button.
    expect(screen.getByText('$2.99 every month.')).toBeInTheDocument()
    expect(screen.getByText('every week')).toBeInTheDocument()
    expect(screen.getByText(/Renews by itself. Cancel any time in Google Play/)).toBeInTheDocument()
    // K15/K50 are the Lenco web prices for weekly/monthly — forbidden here.
    expect(screen.queryByText(/K15|K50/)).toBeNull()
    expect(screen.queryByText(/Secured by Lenco/i)).toBeNull()
    expect(screen.queryByText(/mobile money/i)).toBeNull()
    // "Best value — save vs weekly" is about our website's prices.
    expect(document.body.textContent).not.toMatch(/save vs|%/i)
  })

  it('purchase → verify → success', async () => {
    const user = userEvent.setup()
    purchasePlayProduct.mockResolvedValue({
      productId: 'learner_premium_monthly',
      purchaseToken: 'tok-1',
    })
    verifyPlayPurchases.mockResolvedValue({
      results: [{ status: 'active', planId: 'monthly', productId: 'learner_premium_monthly', expiryTime: FUTURE }],
    })
    renderPanel()
    await user.click(await screen.findByRole('button', { name: /Subscribe with Google Play/i }))
    expect(await screen.findByRole('heading', { name: /Your plan is open/i })).toBeInTheDocument()
    // uid is threaded through so it's stamped as the obfuscated account id.
    expect(purchasePlayProduct).toHaveBeenCalledWith('monthly', 'u1')
    expect(verifyPlayPurchases).toHaveBeenCalledWith({
      purchases: [{ productId: 'learner_premium_monthly', purchaseToken: 'tok-1' }],
      source: 'purchase',
    })
  })

  it('closing Google\'s window goes back to the plans and says nothing', async () => {
    const user = userEvent.setup()
    purchasePlayProduct.mockRejectedValue(playRefusal('USER_CANCELED'))
    renderPanel()
    await user.click(await buyButton())
    expect(await buyButton()).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
    expect(verifyPlayPurchases).not.toHaveBeenCalled()
  })

  // Nobody here knows whether the money moved, so no words may say it did not.
  it.each(['NETWORK_ERROR', 'SERVICE_DISCONNECTED', 'ERROR'])('%s while paying: we say we are not sure, and check', async (code) => {
    const user = userEvent.setup()
    purchasePlayProduct.mockRejectedValue(playRefusal(code))
    restorePlayPlan.mockResolvedValue({ kind: 'active', result: { status: 'active', planId: 'monthly', expiryTime: FUTURE } })
    renderPanel()
    await user.click(await buyButton())
    expect(await screen.findByRole('heading', { name: /not sure about this payment/i })).toBeInTheDocument()
    expect(document.body.textContent).toMatch(/Do not buy again yet/)
    expect(document.body.textContent).not.toMatch(/not (been )?charged/i)
    expect(noteUnsettledPlayPurchase).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Check my payment' }))
    expect(await screen.findByRole('heading', { name: /Your plan is open/i })).toBeInTheDocument()
    expect(purchasePlayProduct).toHaveBeenCalledTimes(1)
  })

  it('a check that cannot reach us keeps saying not to buy again', async () => {
    const user = userEvent.setup()
    purchasePlayProduct.mockRejectedValue(playRefusal('NETWORK_ERROR'))
    restorePlayPlan.mockResolvedValue({ kind: 'failed' })
    renderPanel()
    await user.click(await buyButton())
    await user.click(await screen.findByRole('button', { name: 'Check my payment' }))
    expect(await screen.findByText(/Do not buy again yet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Subscribe with Google Play/i })).toBeNull()
  })

  it('a plan this Google account already owns is opened, not sold again', async () => {
    const user = userEvent.setup()
    purchasePlayProduct.mockRejectedValue(playRefusal('ITEM_ALREADY_OWNED'))
    restorePlayPlan.mockResolvedValue({ kind: 'active', result: { status: 'active', planId: 'monthly', expiryTime: FUTURE } })
    renderPanel()
    await user.click(await buyButton())
    expect(await screen.findByRole('heading', { name: /Your plan is open/i })).toBeInTheDocument()
    expect(restorePlayPlan).toHaveBeenCalledTimes(1)
  })

  it('no internet: nothing is started', async () => {
    const user = userEvent.setup()
    renderPanel()
    const buy = await buyButton()
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await user.click(buy)
    online.mockRestore()
    expect(screen.getByRole('status')).toHaveTextContent(/no internet/i)
    expect(purchasePlayProduct).not.toHaveBeenCalled()
  })

  it.each([
    ['no_play', /sign in with your Google account/i],
    ['offline', /There is no internet/i],
    [undefined, /did not send the prices/i],
  ])('says why the plans cannot be shown (%s)', async (playReason, words) => {
    fetchPlayProducts.mockRejectedValue(Object.assign(new Error('x'), { playReason }))
    renderPanel()
    expect(await screen.findByText(words)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('the X asks first while Google is taking the payment', async () => {
    const user = userEvent.setup()
    purchasePlayProduct.mockReturnValue(new Promise(() => {}))
    const onClose = vi.fn()
    renderPanel({ onClose })
    await user.click(await buyButton())
    await screen.findByText(/Finish the payment in the Google Play window/i)
    await user.click(screen.getByRole('button', { name: /Close upgrade dialog/i }))
    expect(onClose).not.toHaveBeenCalled()
    expect(await screen.findByText(/your plan opens by itself/i)).toBeInTheDocument()
  })

  it('a plan that opens while the window is up ends the selling', async () => {
    const { rerender } = renderPanel()
    await buyButton()
    mockProfile = activePlayLearner()
    await act(async () => rerender(
      <PlayUpgradePanel onClose={() => {}} portal="learner" planIds={['weekly', 'monthly']} defaultPlanId="monthly" />
    ))
    expect(screen.getByRole('heading', { name: 'Your plan' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Subscribe with Google Play/i })).toBeNull()
  })

  it('a guardian-declined account is stopped BEFORE Google\'s sheet opens — nothing is charged', async () => {
    const user = userEvent.setup()
    getUpgradeQuote.mockRejectedValue(Object.assign(new Error('Your account has been restricted by a parent or guardian.'), { code: 'functions/permission-denied' }))
    renderPanel()
    await user.click(await screen.findByRole('button', { name: /Subscribe with Google Play/i }))
    expect(await screen.findByText(/restricted by a parent or guardian/i)).toBeInTheDocument()
    expect(purchasePlayProduct).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Try again/i })).toBeNull()
  })

  it('a non-refusal pre-check failure (offline blip) does not block the purchase', async () => {
    const user = userEvent.setup()
    getUpgradeQuote.mockRejectedValue(Object.assign(new Error('network'), { code: 'functions/unavailable' }))
    purchasePlayProduct.mockResolvedValue({ productId: 'learner_premium_monthly', purchaseToken: 'tok-1' })
    verifyPlayPurchases.mockResolvedValue({
      results: [{ status: 'active', planId: 'monthly', productId: 'learner_premium_monthly', expiryTime: FUTURE }],
    })
    renderPanel()
    await user.click(await screen.findByRole('button', { name: /Subscribe with Google Play/i }))
    expect(await screen.findByRole('heading', { name: /Your plan is open/i })).toBeInTheDocument()
  })

  it('a server consent_denied at verification says Google refunds it, with no retry', async () => {
    const user = userEvent.setup()
    purchasePlayProduct.mockResolvedValue({ productId: 'learner_premium_monthly', purchaseToken: 'tok-1' })
    verifyPlayPurchases.mockResolvedValue({
      results: [{ status: 'consent_denied', message: 'Your account has been restricted by a parent or guardian.', reason: 'consent-denied' }],
    })
    renderPanel()
    await user.click(await screen.findByRole('button', { name: /Subscribe with Google Play/i }))
    expect(await screen.findByText(/refunds it automatically within 3 days/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Check my payment|Try again/i })).toBeNull()
  })

  it('verify failure retries with the SAME token — never re-purchases', async () => {
    const user = userEvent.setup()
    purchasePlayProduct.mockResolvedValue({
      productId: 'learner_premium_monthly',
      purchaseToken: 'tok-once',
    })
    verifyPlayPurchases
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ results: [{ status: 'active', planId: 'monthly', expiryTime: FUTURE }] })
    renderPanel()
    await user.click(await screen.findByRole('button', { name: /Subscribe with Google Play/i }))
    expect(await screen.findByText(/verification pending/i)).toBeInTheDocument()
    expect(screen.getByText(/won’t be charged again/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Check my payment/i }))
    expect(await screen.findByRole('heading', { name: /Your plan is open/i })).toBeInTheDocument()
    expect(purchasePlayProduct).toHaveBeenCalledTimes(1)
    expect(verifyPlayPurchases).toHaveBeenCalledTimes(2)
    expect(verifyPlayPurchases.mock.calls[1][0].purchases[0].purchaseToken).toBe('tok-once')
  })

  it('a server CONFIG error is honest — "on our side" copy, reason captured, retry kept', async () => {
    const user = userEvent.setup()
    purchasePlayProduct.mockResolvedValue({
      productId: 'learner_premium_monthly',
      purchaseToken: 'tok-cfg',
    })
    // What the callable throws when GOOGLE_PLAY_SA_JSON / Play Console
    // linkage is broken — retrying cannot succeed until an admin fixes it.
    const err = new Error('Purchase verification is not configured yet.')
    err.code = 'functions/failed-precondition'
    err.details = { reason: 'play-api-rejected' }
    verifyPlayPurchases.mockRejectedValue(err)
    renderPanel()
    await user.click(await screen.findByRole('button', { name: /Subscribe with Google Play/i }))
    expect(await screen.findByText(/we’re on it/i)).toBeInTheDocument()
    expect(screen.getByText(/problem on our side/i)).toBeInTheDocument()
    // no "tap retry and it'll work" promise for a config failure
    expect(screen.queryByText(/Tap “Check my payment”/i)).toBeNull()
    // …but the button stays: it succeeds the moment the config is fixed
    expect(screen.getByRole('button', { name: /Check my payment/i })).toBeInTheDocument()
    // analytics can now tell config stages apart without a server-log dive
    expect(capture).toHaveBeenCalledWith('play_verify_failed', expect.objectContaining({
      errorCode: 'functions/failed-precondition',
      errorReason: 'play-api-rejected',
    }))
  })

  it('"Restore my plan" opens what this Google account has paid for, or says there is none', async () => {
    const user = userEvent.setup()
    restorePlayPlan.mockResolvedValueOnce({ kind: 'none' })
    restorePlayPlan.mockResolvedValueOnce({ kind: 'active', result: { status: 'active', planId: 'monthly', expiryTime: FUTURE } })
    renderPanel()
    await user.click(await screen.findByRole('button', { name: 'Restore my plan' }))
    expect(await screen.findByRole('status')).toHaveTextContent(/Google account/i)
    await user.click(screen.getByRole('button', { name: 'Restore my plan' }))
    expect(await screen.findByRole('heading', { name: /Your plan is open/i })).toBeInTheDocument()
  })

  it('grade-pack plan ids (no Play product) fall back to the learner pair', async () => {
    renderPanel({ planIds: ['grade7_monthly', 'grade7_termly'] })
    await waitFor(() => expect(fetchPlayProducts).toHaveBeenCalled())
    expect(fetchPlayProducts).toHaveBeenCalledWith(['weekly', 'monthly'])
  })

  it('an already-active subscriber gets the managed panel, not a second checkout', async () => {
    mockProfile = activePlayLearner()
    renderPanel()
    expect(await screen.findByText(/renews by itself/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Open Google Play subscriptions/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Subscribe with Google Play/i })).toBeNull()
    expect(fetchPlayProducts).not.toHaveBeenCalled()
  })

  it('a subscriber who cancelled in Play is told it will not renew', async () => {
    mockProfile = { ...activePlayLearner(), googlePlayAutoRenewing: false }
    renderPanel()
    expect(await screen.findByText(/cancelled this in Google Play, so it will not renew/i)).toBeInTheDocument()
    expect(screen.queryByText(/It renews by itself/i)).toBeNull()
    // Still offered Play's own screen, where it can be restarted.
    expect(screen.getByRole('button', { name: /Open Google Play subscriptions/i })).toBeInTheDocument()
  })

  it('a plan paid for on the website is not sold again, and the app does not point at the website', async () => {
    mockProfile = { ...activePlayLearner(), subscriptionProvider: 'lenco', googlePlayAutoRenewing: undefined }
    renderPanel()
    expect(await screen.findByText(/Your plan runs until/i)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/zedexams\.com|website/i)
    expect(screen.queryByRole('button', { name: /Open Google Play subscriptions/i })).toBeNull()
    expect(openPlaySubscriptionManagement).not.toHaveBeenCalled()
  })
})
