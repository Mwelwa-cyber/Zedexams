/**
 * Go Premium — the promises this screen makes are the point, so they are
 * pinned: every price is read from the checkout catalogue (never typed
 * here), the "Best value" badge appears only on the cycle it is true of,
 * the prototype's "No ads" row the owner ruled out never comes back, and
 * what Premium gives is the one shared list (LEARNER_BENEFITS).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
// `isMinor: false` is what makes this fixture an ADULT, and it has to be
// explicit: resolveAgeBand fails closed, so a learner profile that says
// nothing about age is a child and sees no price at all. The under-18 case is
// its own describe block at the bottom.
let mockNative = false
vi.mock('../../../utils/runtime', async (importOriginal) => ({
  ...(await importOriginal()),
  isNativePlatform: () => mockNative,
}))

let mockProfile
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: mockProfile, currentUser: { uid: 'u1' } }),
}))

let mockSub
vi.mock('../../../hooks/useSubscription', () => ({
  useSubscription: () => mockSub,
}))

let lastModalProps
vi.mock('../../subscription', () => ({
  UpgradeModal: (props) => {
    lastModalProps = props
    return <div data-testid="upgrade-modal" />
  },
}))

import { PLANS } from '../../../engines/payment-engine/subscriptionConfig'
import { LEARNER_BENEFITS } from '../../../engines/payment-engine/learnerBenefits'
import PremiumPanel from './PremiumPanel'

const section = { id: 'premium', label: 'Premium' }

beforeEach(() => {
    mockProfile = { role: 'learner', isMinor: false }
  mockSub = { tierLabel: 'Free', isPremium: false }
  mockNative = false
  lastModalProps = null
})

describe('PremiumPanel', () => {
  it('prices the card and passes from the checkout catalogue', () => {
    render(<PremiumPanel section={section} />)
    // Monthly is the default cycle.
    expect(screen.getByText(`K${PLANS.monthly.priceZMW}`)).toBeInTheDocument()
    expect(screen.getByText('per month')).toBeInTheDocument()
    expect(screen.getByText(`K${PLANS.day_pass.priceZMW}`)).toBeInTheDocument()
    expect(screen.getByText(`K${PLANS.term_pass.priceZMW}`)).toBeInTheDocument()
  })

  it('switches price and period when the cycle toggles to Weekly', () => {
    render(<PremiumPanel section={section} />)
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }))
    expect(screen.getByText(`K${PLANS.weekly.priceZMW}`)).toBeInTheDocument()
    expect(screen.getByText('per week')).toBeInTheDocument()
  })

  it('shows "Best value" only on the cycle it is true of', () => {
    render(<PremiumPanel section={section} />)
    expect(screen.getByText('Best value')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }))
    // Pinned to the Weekly price the badge would be a false claim.
    expect(screen.queryByText('Best value')).toBeNull()
  })

  it('lists what Premium gives from the one shared list, and nothing else', () => {
    const { container } = render(<PremiumPanel section={section} />)
    const shown = [...container.querySelectorAll('li')].map((li) => li.textContent.replace('✓', '').trim())
    expect(shown).toEqual([...LEARNER_BENEFITS])
    // ZedExams shows no ads on any plan, and there is no AI tutor.
    expect(container.textContent).not.toMatch(/no ads|AI /i)
  })

  it('opens the checkout pre-selected on the tapped plan', () => {
    render(<PremiumPanel section={section} />)
    fireEvent.click(screen.getByRole('button', { name: /Day pass/ }))
    expect(screen.getByTestId('upgrade-modal')).toBeInTheDocument()
    expect(lastModalProps.defaultPlanId).toBe('day_pass')
    expect(lastModalProps.planIds).toContain('term_pass')
  })

  it('opens the checkout on the CTA with the toggled cycle', () => {
    render(<PremiumPanel section={section} />)
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }))
    fireEvent.click(screen.getByRole('button', { name: /Get Premium/ }))
    expect(lastModalProps.defaultPlanId).toBe('weekly')
  })

  // The reason this panel changed. zedexams.com/child-safety promises an
  // unapproved under-18 learner no purchases (enforced on the server), and
  // platformMayShowPrice is the shared, fail-closed predicate the screens use.
  describe('under-18 learners on the web — a parent pays', () => {
    for (const [label, profile] of [
      ['a learner known to be a minor', { role: 'learner', isMinor: true }],
      ['a learner whose age is unknown (fails closed)', { role: 'learner' }],
    ]) {
      it(`shows the plans and the price to ${label}`, () => {
        mockProfile = profile
        render(<MemoryRouter><PremiumPanel section={{ id: 'premium', label: 'Premium' }} /></MemoryRouter>)
        expect(document.body.textContent).toMatch(/K\s?\d/)
        expect(screen.queryByRole('link', { name: /grown-up/i })).toBeNull()
      })
    }
  })

  describe('under-18 learners in the Android build', () => {
    beforeEach(() => { mockNative = true })

    it('sees the same plans as everyone — Google Play owns the purchase sheet', () => {
      mockProfile = { role: 'learner', isMinor: true }
      render(<MemoryRouter><PremiumPanel section={{ id: 'premium', label: 'Premium' }} /></MemoryRouter>)
      expect(screen.getByText(/Go Premium/i)).toBeTruthy()
      expect(screen.queryByRole('link', { name: /grown-up/i })).toBeNull()
    })
  })
})
