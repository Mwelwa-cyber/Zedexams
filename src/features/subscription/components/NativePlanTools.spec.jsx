import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import NativePlanTools from './NativePlanTools'

const native = vi.hoisted(() => ({ on: true }))
vi.mock('../../../utils/runtime', async (orig) => ({ ...(await orig()), isNativePlatform: () => native.on }))
const restorePlayPlan = vi.fn()
const openPlaySubscriptionManagement = vi.fn()
vi.mock('../../../utils/playBilling', () => ({
  restorePlayPlan: (...a) => restorePlayPlan(...a),
  openPlaySubscriptionManagement: (...a) => openPlaySubscriptionManagement(...a),
}))
const Btn = (props) => <button type="button" {...props} />
const tools = (props) => render(<NativePlanTools Btn={Btn} until="21 January 2027" {...props} />)

beforeEach(() => { vi.clearAllMocks(); native.on = true })

describe('NativePlanTools', () => {
  it('draws nothing on the website', () => {
    native.on = false
    expect(tools({ profile: {}, isPro: false }).container).toBeEmptyDOMElement()
  })

  it('a running Google Play plan: when it renews, how to change it, and where', async () => {
    tools({ isPro: true, profile: { subscriptionProvider: 'google_play', googlePlayAutoRenewing: true, googlePlayProductId: 'learner_premium_weekly' } })
    expect(screen.getByText(/renews by itself on 21 January 2027.*cancel this one in Google Play first/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Restore my plan' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Open Google Play subscriptions' }))
    await vi.waitFor(() => expect(openPlaySubscriptionManagement).toHaveBeenCalledWith('learner_premium_weekly'))
  })

  it.each([
    [{ kind: 'active' }, /open again/i],
    [{ kind: 'none' }, /No ZedExams plan was found on this Google account/],
    [{ kind: 'failed' }, /We could not check/],
  ])('Restore my plan answers in words (%o)', async (answer, words) => {
    restorePlayPlan.mockResolvedValue(answer)
    tools({ isPro: false, profile: {} })
    await userEvent.click(screen.getByRole('button', { name: 'Restore my plan' }))
    expect(await screen.findByText(words)).toBeInTheDocument()
  })
})
