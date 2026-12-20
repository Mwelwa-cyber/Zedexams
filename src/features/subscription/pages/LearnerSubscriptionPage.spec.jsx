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
vi.mock('../components/UpgradeModal', () => ({ default: () => null }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ userProfile: { role: 'learner' } }) }))
const sub = { current: {} }
vi.mock('../../../hooks/useSubscriptionReminder', () => ({ useSubscriptionReminder: () => sub.current }))

import LearnerSubscriptionPage, { planWhenLine } from './LearnerSubscriptionPage'

function mount() {
  return render(
    <MemoryRouter initialEntries={['/my-subscription']}>
      <div className="lhx"><LearnerSubscriptionPage /></div>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  sub.current = {
    status: SUB_STATUS.FREE, audience: 'learner', isPro: false, isTrial: false,
    planLabel: 'Free', benefits: ['Every past paper and its quiz'], expiry: null, daysLeft: null,
  }
})

describe('planWhenLine', () => {
  it('says when an active plan ends, and what a free or ended plan means', () => {
    expect(planWhenLine({ hasAccess: true, status: SUB_STATUS.TRIAL, expiryLabel: '21 December 2026', daysLeft: 1 }))
      .toBe('Ends 21 December 2026 · 1 day left')
    expect(planWhenLine({ hasAccess: false, status: SUB_STATUS.FREE })).toBe('Free lessons and papers only')
    expect(planWhenLine({ hasAccess: false, status: SUB_STATUS.EXPIRED })).toMatch(/ended/)
  })
})

describe('LearnerSubscriptionPage', () => {
  it('offers ZedExams Pro to a free learner, with no price on the page', () => {
    const { container } = mount()
    expect(screen.getByRole('heading', { level: 1, name: 'My subscription' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Get ZedExams Pro' })).toBeTruthy()
    expect(container.textContent).not.toMatch(/\bK\s?\d|ZMW|\$\d/)
  })

  it('shows no buy button to a learner who already has Pro', () => {
    sub.current = { ...sub.current, status: SUB_STATUS.PRO, isPro: true, planLabel: 'Pro' }
    mount()
    expect(screen.queryByRole('button', { name: /Get ZedExams Pro|Renew/ })).toBeNull()
    expect(screen.getByText('What your plan includes')).toBeTruthy()
  })
})
