/**
 * PremiumCard — the Premium tile on the learner settings dashboard.
 *
 * This card had no spec at all while carrying a purchase CTA on a child's
 * screen. `platformMayShowPrice` is the shared, fail-closed predicate the other
 * price surfaces already use — this one simply did not call it.
 *
 * On the web an under-18 learner sees the upgrade CTA, because a parent pays
 * (the checkout asks for the parent's number). In the Android build they do
 * not (Play's Families policy), and what the card may still show is the
 * CURRENT PLAN: a fact about their account, not an offer.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

// DashboardCards is one module for every settings tile, so importing it pulls
// in the progress/a11y/theme chain — which reaches Firebase Functions at module
// scope. None of it is what this card renders, so it is all stubbed.
vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../lib/useProgressData', () => ({ default: () => ({ loading: false, data: null }) }))
vi.mock('../lib/useA11y', () => ({ useA11y: () => ({}), updateA11y: vi.fn() }))
vi.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: 'default', setTheme: vi.fn() }),
  DEFAULT_THEME: 'default',
}))
vi.mock('./SaveContext', () => ({ useSettingsSave: () => ({ markDirty: vi.fn(), save: vi.fn() }) }))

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
vi.mock('../../../hooks/useSubscription', () => ({ useSubscription: () => mockSub }))

vi.mock('../../subscription', () => ({
  UpgradeModal: () => <div data-testid="upgrade-modal" />,
}))

const { PremiumCard } = await import('./DashboardCards')
const { LEARNER_BENEFITS } = await import('../../../engines/payment-engine/learnerBenefits')

describe('PremiumCard', () => {
  beforeEach(() => {
    // isMinor:false is what makes a fixture an adult — resolveAgeBand fails
    // closed, so silence about age means child.
    mockProfile = { role: 'learner', isMinor: false }
    mockSub = { tierLabel: 'Premium', isPremium: false }
    mockNative = false
  })

  it('offers the upgrade to an adult', () => {
    render(<PremiumCard onOpen={() => {}} />)
    expect(screen.getByText(/Upgrade Now/i)).toBeTruthy()
  })

  for (const [label, profile] of [
    ['a known minor', { role: 'learner', isMinor: true }],
    ['an unknown age (fails closed)', { role: 'learner' }],
  ]) {
    it(`offers the upgrade to ${label} on the web — a parent pays`, () => {
      mockProfile = profile
      render(<PremiumCard onOpen={() => {}} />)
      expect(screen.getByText(/Upgrade Now/i)).toBeTruthy()
    })
  }

  for (const [label, profile] of [
    ['a known minor', { role: 'learner', isMinor: true }],
    ['an unknown age', { role: 'learner' }],
  ]) {
    it(`offers the upgrade to ${label} in the Android build — Google Play owns the sheet`, () => {
      mockNative = true
      mockProfile = profile
      render(<PremiumCard onOpen={() => {}} />)
      expect(screen.getByText(/Upgrade Now/i)).toBeTruthy()
    })
  }

  it('shows no purchase CTA when there is no profile at all, on the web too', () => {
    // An absent profile is not evidence of an adult, and on this screen it is
    // not evidence of a learner either: there is nobody to sell to yet.
    mockProfile = null
    render(<PremiumCard onOpen={() => {}} />)
    expect(screen.queryByText(/Upgrade Now/i)).toBeNull()
  })

  it('lists what Premium gives from the one shared list', () => {
    const { container } = render(<PremiumCard onOpen={() => {}} />)
    expect([...container.querySelectorAll('li')].map((li) => li.textContent)).toEqual([...LEARNER_BENEFITS])
  })

  it('still lets an adult on Premium manage their plan', () => {
    mockSub = { tierLabel: 'Premium', isPremium: true }
    render(<PremiumCard onOpen={() => {}} />)
    expect(screen.getByText(/Manage plan/i)).toBeTruthy()
  })
})
