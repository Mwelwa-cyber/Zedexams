/**
 * My subscription for a learner (learner shell, Z-Study). Same facts as the
 * standalone page; checked here: the plan line, the button only when there
 * is something to get, and no price anywhere on the page.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { SUB_STATUS } from '../../../engines/payment-engine/subscriptionStatus'

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../components/UpgradeModal', () => ({ default: () => <div>checkout</div> }))
const profile = { current: {} }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ userProfile: profile.current }) }))
const sub = { current: {} }
vi.mock('../../../hooks/useSubscriptionReminder', () => ({ useSubscriptionReminder: () => sub.current }))

import LearnerSubscriptionPage, { planWhenLine } from './LearnerSubscriptionPage'

function mount(state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/my-subscription', state }]}>
      <div className="lhx"><LearnerSubscriptionPage /></div>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  profile.current = { role: 'learner', grade: 7 }
  sub.current = {
    status: SUB_STATUS.FREE, audience: 'learner', isPro: false, isTrial: false,
    planLabel: 'Free', benefits: ['Every past paper and its quiz'], expiry: null, daysLeft: null,
  }
})

describe('planWhenLine', () => {
  it('says when an active plan ends, and what a free or ended plan means', () => {
    expect(planWhenLine({ hasAccess: true, status: SUB_STATUS.TRIAL, expiryLabel: '21 December 2026', daysLeft: 1 }))
      .toBe('Ends on 21 December 2026 · 1 day left')
    expect(planWhenLine({ hasAccess: false, status: SUB_STATUS.FREE })).toBe('You are on the free plan')
    expect(planWhenLine({ hasAccess: false, status: SUB_STATUS.EXPIRED })).toMatch(/ended/)
  })
})

describe('LearnerSubscriptionPage', () => {
  it('names the page its Back opens', () => {
    mount()
    expect(screen.getByRole('heading', { level: 1, name: 'My subscription' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back to Home' })).toBeInTheDocument()
  })

  it('offers Premium to a free learner, with no price on the page', () => {
    const { container } = mount()
    expect(screen.getByRole('heading', { level: 1, name: 'My subscription' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Get Premium' })).toBeTruthy()
    expect(container.textContent).not.toMatch(/\bK\s?\d|ZMW|\$\d/)
  })

  it('opens the checkout on the plan a learner picked', () => {
    mount({ planId: 'weekly' })
    expect(screen.getByText('checkout')).toBeTruthy()
  })

  it('does not sell a plan to a learner whose grade is not open', () => {
    profile.current = { role: 'learner', grade: 5 }
    for (const status of [SUB_STATUS.FREE, SUB_STATUS.EXPIRED]) {
      sub.current = { ...sub.current, status, benefits: ['Every note, right to the end'] }
      const { container, unmount } = mount({ planId: 'weekly' })
      expect(container.textContent).toContain('Grade 5 is not open yet. You can use the Grade 7 past papers now.')
      expect(screen.getByRole('link', { name: 'Grade 7 past papers' })).toHaveAttribute('href', '/papers?grade=7')
      expect(screen.queryByRole('button', { name: /Get Premium|Renew/ })).toBeNull()
      expect(screen.queryByText('checkout')).toBeNull()
      expect(container.textContent).not.toMatch(/Every note|Renew|for your grade/)
      unmount()
    }
  })

  it('tells a learner whose grade is not open what a plan they already have gives them', () => {
    profile.current = { role: 'learner', grade: 5 }
    sub.current = { ...sub.current, status: SUB_STATUS.PRO, isPro: true, planLabel: 'Premium', benefits: ['Every note, right to the end'] }
    const { container } = mount()
    expect(container.textContent).toMatch(/All the questions in every past paper quiz/)
    expect(container.textContent).not.toMatch(/Every note|for your grade/)
  })

  it('shows no buy button to a learner who already has Premium', () => {
    sub.current = { ...sub.current, status: SUB_STATUS.PRO, isPro: true, planLabel: 'Premium' }
    mount()
    expect(screen.queryByRole('button', { name: /Get Premium|Renew/ })).toBeNull()
    expect(screen.getByText('What your plan includes')).toBeTruthy()
  })
})
