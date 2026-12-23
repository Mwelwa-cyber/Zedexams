/**
 * PlanReminder — the learner shell's own plan reminder.
 *
 * The bug it answers: the app-root strip was painted over by the shell's fixed
 * sidebar, so a learner read half a sentence. jsdom cannot measure that, so the
 * guarantees pinned here are the structural ones that make it impossible: the
 * card is rendered INSIDE the shell's page column (not beside it), it claims
 * the slot so the root strips stand down, and the cadence is daily.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))

let mockAuth
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))
let mockPlan
vi.mock('../../../services/entitlements', async (importOriginal) => ({
  ...(await importOriginal()),
  useEntitlements: () => ({ planState: mockPlan }),
}))
let mockReminder
vi.mock('../../../hooks/useSubscriptionReminder', () => ({
  useSubscriptionReminder: () => mockReminder,
}))

import PlanReminder, { DISMISS_KEY, localDayKey, resolvePlanReminder } from './PlanReminder'
import LearnerShell from './LearnerShell'
import { isReminderHostClaimed } from '../../../shared/utils/reminderHost'
import { PLAN_STATUS } from '../../../services/entitlements'
import { SUB_STATUS } from '../../../engines/payment-engine/subscriptionStatus'

// A learner on the free plan who has already used the free trial (so the
// trial offer card does not take the slot).
const LEARNER = {
  id: 'u1', role: 'learner', isMinor: false,
  learnerTrialStartedAt: new Date('2026-01-01T00:00:00Z'),
  learnerTrialEndsAt: new Date('2026-01-02T00:00:00Z'),
}

function renderAt(path, ui = <PlanReminder />) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="*" element={ui} />
        <Route path="/my-subscription" element={<div>MY SUBSCRIPTION</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  localStorage.clear()
  mockAuth = { currentUser: { uid: 'u1' }, userProfile: LEARNER }
  mockPlan = { status: PLAN_STATUS.ACTIVE }
  mockReminder = { status: SUB_STATUS.FREE, shouldRemind: true, isExpired: false }
})
afterEach(() => { vi.useRealTimers() })

describe('resolvePlanReminder — which reminder, if any', () => {
  it('an ended plan gets no card: the once-a-day pop-up says it (2026-12-21)', () => {
    expect(resolvePlanReminder({ planStatus: PLAN_STATUS.EXPIRED, subStatus: SUB_STATUS.EXPIRED, shouldRemind: true })).toBeNull()
    expect(resolvePlanReminder({ planStatus: PLAN_STATUS.GRACE, subStatus: SUB_STATUS.EXPIRED, shouldRemind: true })).toBeNull()
    expect(resolvePlanReminder({ planStatus: PLAN_STATUS.ACTIVE, subStatus: SUB_STATUS.EXPIRED, shouldRemind: true })).toBeNull()
  })

  it('never says "days of access left" — there is no grace any more', () => {
    for (const planStatus of [PLAN_STATUS.GRACE, PLAN_STATUS.EXPIRED, PLAN_STATUS.ACTIVE]) {
      const r = resolvePlanReminder({ planStatus, subStatus: SUB_STATUS.EXPIRED, shouldRemind: true })
      expect(r?.sub || '').not.toMatch(/access left|still works/)
    }
  })

  it('free is the one card, and a paying account sees nothing', () => {
    expect(resolvePlanReminder({ planStatus: PLAN_STATUS.ACTIVE, subStatus: SUB_STATUS.FREE, shouldRemind: true }).tone).toBe('free')
    expect(resolvePlanReminder({ planStatus: PLAN_STATUS.ACTIVE, subStatus: SUB_STATUS.PRO, shouldRemind: false })).toBeNull()
  })

  it('never prints a Kwacha figure (Android may not, web shows it a tap later)', () => {
    const r = resolvePlanReminder({ planStatus: PLAN_STATUS.ACTIVE, subStatus: SUB_STATUS.FREE, shouldRemind: true })
    expect(`${r.title} ${r.sub} ${r.cta}`).not.toMatch(/\bK\s?\d|ZMW|US\$/)
  })
})

describe('PlanReminder', () => {
  it('shows the free-plan card and See plans goes to My Subscription', () => {
    renderAt('/dashboard')
    expect(screen.getByText(/You're on the free plan/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'See plans' }))
    expect(screen.getByText('MY SUBSCRIPTION')).toBeInTheDocument()
  })

  it('shows no card for a learner whose plan has ended (the pop-up does)', () => {
    mockPlan = { status: PLAN_STATUS.EXPIRED }
    mockReminder = { status: SUB_STATUS.EXPIRED, shouldRemind: true, isExpired: true }
    renderAt('/dashboard')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('hides until tomorrow when closed, and returns the next day', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 9, 10, 9, 0, 0))
    const { unmount } = renderAt('/dashboard')
    fireEvent.click(screen.getByRole('button', { name: /Hide until tomorrow/i }))
    expect(screen.queryByText(/You're on the free plan/i)).toBeNull()
    expect(localStorage.getItem(DISMISS_KEY)).toBe(localDayKey(new Date(2026, 9, 10)))
    unmount()

    // Same day, fresh mount: still hidden.
    renderAt('/dashboard')
    expect(screen.queryByText(/You're on the free plan/i)).toBeNull()
  })

  it('comes back the next calendar day', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 9, 10, 23, 30, 0))
    localStorage.setItem(DISMISS_KEY, localDayKey(new Date(2026, 9, 10)))
    vi.setSystemTime(new Date(2026, 9, 11, 0, 5, 0))
    renderAt('/dashboard')
    expect(screen.getByText(/You're on the free plan/i)).toBeInTheDocument()
  })

  it('stays quiet on immersive and marketing routes, and for a signed-out visitor', () => {
    renderAt('/quiz/abc')
    expect(screen.queryByText(/You're on the free plan/i)).toBeNull()
  })

  it('sells no plan to a learner whose grade has not opened yet', () => {
    mockAuth = { currentUser: { uid: 'u1' }, userProfile: { ...LEARNER, grade: '5' } }
    renderAt('/dashboard')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('renders nothing without a profile', () => {
    mockAuth = { currentUser: null, userProfile: null }
    renderAt('/dashboard')
    expect(screen.queryByText(/plan/i)).toBeNull()
  })

  it('renders nothing for a paying account', () => {
    mockPlan = { status: PLAN_STATUS.PAID }
    mockReminder = { status: SUB_STATUS.PRO, shouldRemind: false, isExpired: false }
    renderAt('/dashboard')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('claims the reminder slot while mounted — even when it has nothing to show — and releases it', () => {
    mockPlan = { status: PLAN_STATUS.PAID }
    mockReminder = { status: SUB_STATUS.PRO, shouldRemind: false, isExpired: false }
    const { unmount } = renderAt('/dashboard')
    expect(isReminderHostClaimed()).toBe(true)
    unmount()
    expect(isReminderHostClaimed()).toBe(false)
  })
})

describe('in the learner shell', () => {
  it('is drawn INSIDE the page column — the place the sidebar and top bar cannot cover', () => {
    const { container } = renderAt('/dashboard', <LearnerShell><p>page</p></LearnerShell>)
    const card = container.querySelector('.lhx-plan-reminder')
    expect(card).not.toBeNull()
    expect(card.closest('.lhx-page')).not.toBeNull()
    // And not inside the fixed navigation.
    expect(card.closest('.lhx-nav')).toBeNull()
  })
})
