/**
 * PlanEndingPopup — the "your plan is ending" pop-up the owner approved on
 * 2026-12-14: the right words for each step, nobody who should not see it,
 * once per step, and only when the interruption budget allows.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

let mockProfile = null
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: mockProfile }),
}))
vi.mock('../../../hooks/useTeacherUsage', () => ({
  useTeacherUsage: () => ({ data: null, loading: false, error: null }),
  TOOL_TO_FEATURE: { lesson_plan: 'plans' },
}))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
let mockNative = false
vi.mock('../../../utils/runtime', () => ({ isNativePlatform: () => mockNative }))

import { interruptionBudget } from '../../../services/entitlements'
import { OWN_CADENCE_SURFACES } from '../../../services/entitlements/interruptionBudget'
import { popupIsWaiting } from '../../../shared/utils/popupsWaiting'
import PlanEndingPopup, { SURFACE } from './PlanEndingPopup'
import { SHOWN_KEY, STEP, TRIAL_ENDED_DAYS, calendarDaysBetween, planEndingCopy, resolvePlanEnding } from '../lib/planEndingReminder'

const DAY = 864e5
const NOW = new Date(2026, 11, 14, 9, 0)
const at = (days, hour = 10) => new Date(2026, 11, 14 + days, hour, 0)

const learner = (extra = {}) => ({
  role: 'learner', premium: true, subscriptionPlan: 'monthly', subscriptionExpiry: at(3), ...extra,
})
const teacher = (extra = {}) => ({
  role: 'teacher', teacherPlan: 'pro', subscriptionPlan: 'pro_monthly', teacherPlanExpiresAt: at(1), ...extra,
})

function settleBudget() {
  interruptionBudget.hydrate({ sessions: 20, firstSeenAt: new Date(Date.now() - 30 * DAY).toISOString() })
}

let lastLocation = null
function Spy() {
  lastLocation = useLocation()
  return null
}
function renderAt(path = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PlanEndingPopup />
      <Routes><Route path="*" element={<Spy />} /></Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
  localStorage.removeItem(SHOWN_KEY)
  mockNative = false
  mockProfile = null
  lastLocation = null
})

describe('resolvePlanEnding — which step', () => {
  it.each([
    [4, null], [3, STEP.D3], [2, STEP.D3], [1, STEP.D1], [0, STEP.D0], [-1, STEP.ENDED], [-40, STEP.ENDED],
  ])('%i calendar days left → %s', (days, step) => {
    const r = resolvePlanEnding(learner({ subscriptionExpiry: at(days) }), { now: NOW })
    expect(r?.step ?? null).toBe(step)
  })

  it('counts calendar days, not 24-hour blocks', () => {
    expect(calendarDaysBetween(new Date(2026, 11, 14, 23, 50), new Date(2026, 11, 15, 0, 10))).toBe(1)
  })

  it('the day it ends, after the hour, reads as ended', () => {
    const r = resolvePlanEnding(learner({ subscriptionExpiry: at(0, 7) }), { now: NOW })
    expect(r.ended).toBe(true)
    expect(planEndingCopy(r).heading).toBe('Your Premium plan ended today')
  })
})

describe('an ended learner plan — the pop-up in place of the top strips (2026-12-21)', () => {
  it('says the subscription has expired, with no "days of access left"', () => {
    const copy = planEndingCopy(resolvePlanEnding(learner({ subscriptionExpiry: at(-2) }), { now: NOW }))
    expect(copy.heading).toBe('Your subscription has expired')
    expect(copy.dateLine).toBe('It ended on Saturday 12 December')
    expect(copy.body).toMatch(/Renew to get whole notes, every past paper question, exam mode and Listen back/)
    expect(`${copy.heading} ${copy.body}`).not.toMatch(/access left|still works/)
    expect(copy.primary).toBe('Renew now')
    expect(copy.secondary).toBe('Not now')
  })

  it('comes back once a day: the key carries the day', () => {
    const today = resolvePlanEnding(learner({ subscriptionExpiry: at(-2) }), { now: NOW })
    const tomorrow = resolvePlanEnding(learner({ subscriptionExpiry: at(-2) }), { now: at(1, 9) })
    expect(today.key).not.toBe(tomorrow.key)
    expect(resolvePlanEnding(learner({ subscriptionExpiry: at(-2) }), { now: at(0, 18) }).key).toBe(today.key)
  })

  it('a Day pass is told it has ended too, though never warned ahead', () => {
    expect(resolvePlanEnding(learner({ subscriptionPlan: 'day_pass', subscriptionExpiry: at(-1) }), { now: NOW }).step).toBe(STEP.ENDED)
    expect(resolvePlanEnding(learner({ subscriptionPlan: 'day_pass', subscriptionExpiry: at(0) }), { now: NOW })).toBeNull()
  })

  it('says it is next while it is due, so Home asks nothing first', async () => {
    mockProfile = learner({ subscriptionExpiry: new Date(Date.now() - 2 * DAY) })
    interruptionBudget.__reset({ appOpenAt: Date.now() }) // the first ten seconds
    const first = renderAt()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(popupIsWaiting()).toBe(true)
    first.unmount()
    expect(popupIsWaiting()).toBe(false)
    interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
    settleBudget()
    renderAt()
    expect(popupIsWaiting()).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(popupIsWaiting()).toBe(false)
  })

  it('not for a child whose guardian pays', () => {
    expect(resolvePlanEnding(learner({ subscriptionExpiry: at(-2), subscriptionGrantedByGuardian: 'mum' }), { now: NOW })).toBeNull()
  })

  it('shows for a learner whose plan has ended, and Not now keeps it away for the day', async () => {
    settleBudget()
    mockProfile = learner({ subscriptionExpiry: new Date(Date.now() - 2 * DAY) })
    const { unmount } = renderAt()
    expect(screen.getByRole('dialog')).toHaveTextContent('Your subscription has expired')
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    unmount()
    settleBudget()
    renderAt()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('closing the reminders before the end does not hide the one after it', () => {
  it('the budget knows this pop-up by name', () => {
    expect(OWN_CADENCE_SURFACES).toContain(SURFACE)
  })

  it('a learner who closed all three still hears it has expired, today and tomorrow', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(NOW)
      interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
      settleBudget()
      const user = userEvent.setup()
      const closeOn = async (day, words, button) => {
        vi.setSystemTime(at(day, 9))
        const view = renderAt()
        expect(screen.getByRole('dialog')).toHaveTextContent(words)
        await user.click(screen.getByRole('button', { name: button }))
        view.unmount()
      }
      mockProfile = learner({ subscriptionExpiry: at(3) })
      await closeOn(0, 'ends in 3 days', 'Remind me later')
      await closeOn(2, 'ends tomorrow', 'Remind me later')
      await closeOn(3, 'ends today', 'Remind me later')
      await closeOn(4, 'Your subscription has expired', 'Not now')
      await closeOn(5, 'Your subscription has expired', 'Not now')
    } finally {
      vi.useRealTimers()
    }
  })

  it('an app left open overnight says it again when it comes back to the front', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(NOW)
      interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
      settleBudget()
      mockProfile = learner({ subscriptionExpiry: at(-2) })
      renderAt()
      await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      vi.setSystemTime(at(1, 8))
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      expect(screen.getByRole('dialog')).toHaveTextContent('Your subscription has expired')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('a teacher whose plan or trial has ended (2026-12-23)', () => {
  const ago = (days) => new Date(Date.now() - days * DAY)

  it('a paid plan: once a day until they renew, however long ago', () => {
    const r = resolvePlanEnding(teacher({ teacherPlanExpiresAt: at(-40) }), { now: NOW })
    expect(r.step).toBe(STEP.ENDED)
    expect(r.key).not.toBe(resolvePlanEnding(teacher({ teacherPlanExpiresAt: at(-40) }), { now: at(1) }).key)
    const copy = planEndingCopy(r)
    expect(copy.heading).toBe('Your Pro plan has ended')
    expect(copy.body).toMatch(/schemes of work, lesson plans and tests/)
    expect(copy.price).toBe('K59')
    expect(copy.primary).toBe('Renew now')
  })

  it('a Max teacher reads Max', () => {
    const max = teacher({ teacherPlan: 'max', subscriptionPlan: 'max_monthly', teacherPlanExpiresAt: at(-1) })
    expect(planEndingCopy(resolvePlanEnding(max, { now: NOW })).heading).toBe('Your Max plan has ended')
  })

  it('a free trial: for a week, then never again', () => {
    const on = (days) => resolvePlanEnding(trialTeacher({ teacherTrialEndsAt: at(-days) }), { now: NOW })
    const copy = planEndingCopy(on(1))
    expect(copy.heading).toBe('Your free trial has ended')
    expect(copy.primary).toBe('Upgrade to Pro')
    expect(copy.price).toBe('K59 a month')
    expect(planEndingCopy(on(1), { native: true }).price).toBeNull()
    expect(on(TRIAL_ENDED_DAYS).step).toBe(STEP.ENDED)
    expect(on(TRIAL_ENDED_DAYS + 1)).toBeNull()
  })

  it('opens on the teacher home page, and Renew now goes to their checkout', async () => {
    settleBudget()
    mockProfile = teacher({ teacherPlanExpiresAt: ago(3) })
    renderAt('/teacher')
    expect(screen.getByRole('dialog')).toHaveTextContent('Your Pro plan has ended')
    await userEvent.click(screen.getByRole('button', { name: 'Renew now' }))
    expect(lastLocation.pathname).toBe('/teacher/subscription')
    expect(lastLocation.state).toEqual({ planId: 'pro_monthly' })
  })

  it('is told on a new phone too, but a plan that is only ending soon still waits', () => {
    // First visit on this device: inside the new-account wait.
    interruptionBudget.hydrate({ sessions: 1, firstSeenAt: new Date().toISOString() })
    mockProfile = teacher({ teacherPlanExpiresAt: ago(3) })
    const ended = renderAt('/teacher')
    expect(screen.getByRole('dialog')).toHaveTextContent('Your Pro plan has ended')
    ended.unmount()
    interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
    interruptionBudget.hydrate({ sessions: 1, firstSeenAt: new Date().toISOString() })
    mockProfile = teacher({ teacherPlanExpiresAt: new Date(Date.now() + DAY) })
    renderAt('/teacher')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('never opens over a page being filled in', () => {
    settleBudget()
    mockProfile = teacher({ teacherPlanExpiresAt: ago(3) })
    renderAt('/teacher/register')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('resolvePlanEnding — who never sees it', () => {
  it.each([
    ['a free learner', learner({ premium: false })],
    ['a Day pass', learner({ subscriptionPlan: 'day_pass' })],
    ['a plan set to stop', learner({ cancelAtPeriodEnd: true })],
    ['Google Play renewing by itself', learner({ googlePlayAutoRenewing: true })],
    ['a child whose guardian pays', learner({ subscriptionGrantedByGuardian: 'mum' })],
    ['a teacher on a trial', teacher({ teacherPlan: 'trial' })],
    ['an admin', learner({ role: 'admin' })],
  ])('%s', (_name, profile) => {
    expect(resolvePlanEnding(profile, { now: NOW })).toBeNull()
  })
})

describe('an old Google Play flag on a plan paid another way', () => {
  it('still gets the reminder', () => {
    const profile = learner({ googlePlayAutoRenewing: true, subscriptionProvider: 'lenco' })
    expect(resolvePlanEnding(profile, { now: NOW })).not.toBeNull()
  })
})

describe('the words', () => {
  it('teacher, 1 day — as in the approved mock-up', () => {
    const copy = planEndingCopy(resolvePlanEnding(teacher(), { now: NOW }))
    expect(copy.heading).toBe('Your Pro plan ends tomorrow')
    expect(copy.dateLine).toMatch(/^Ends Tuesday 15 December at 10:00$/)
    expect(copy.body).toBe('Renew now to keep making schemes of work, lesson plans and tests.')
    expect(copy.planName).toBe('Pro · Monthly')
    expect(copy.price).toBe('K59')
    expect(copy.primary).toBe('Renew now')
    expect(copy.secondary).toBe('Remind me later')
  })

  it('learner, 3 days', () => {
    const copy = planEndingCopy(resolvePlanEnding(learner(), { now: NOW }))
    expect(copy.heading).toBe('Your Premium plan ends in 3 days')
    expect(copy.body).toBe('Renew now to keep whole notes, every past paper question and exam mode. Your results stay either way.')
  })

  it('Max teachers see Max', () => {
    const copy = planEndingCopy(resolvePlanEnding(teacher({ teacherPlan: 'max', subscriptionPlan: 'max_monthly' }), { now: NOW }))
    expect(copy.heading).toBe('Your Max plan ends tomorrow')
  })

  it('no price on Android, where Google Play shows it', () => {
    const copy = planEndingCopy(resolvePlanEnding(teacher(), { now: NOW }), { native: true })
    expect(copy.price).toBeNull()
  })
})

const trialTeacher = (extra = {}) => ({
  role: 'teacher', teacherPlan: 'trial', subscriptionPlan: 'free', teacherTrialEndsAt: at(1), ...extra,
})

describe('a teacher on the free trial', () => {
  it.each([
    [3, null], [2, null], [1, STEP.D1], [0, STEP.D0], [-1, STEP.ENDED],
  ])('%i calendar days left → %s (never three days ahead)', (days, step) => {
    const r = resolvePlanEnding(trialTeacher({ teacherTrialEndsAt: at(days) }), { now: NOW })
    expect(r?.step ?? null).toBe(step)
  })

  it('the day before: trial words, Teacher Pro and its price', () => {
    const r = resolvePlanEnding(trialTeacher(), { now: NOW })
    expect(r.trial).toBe(true)
    expect(r.planId).toBe('pro_monthly')
    const copy = planEndingCopy(r)
    expect(copy.heading).toBe('Your free trial ends tomorrow')
    expect(copy.dateLine).toBe('Ends Tuesday 15 December at 10:00')
    expect(copy.planName).toBe('Teacher Pro')
    expect(copy.price).toBe('K59 a month')
    expect(copy.primary).toBe('Upgrade to Pro')
    expect(planEndingCopy(r, { native: true }).price).toBeNull()
  })

  it('the Free starter: silent while papers are left, then speaks of its downloads', () => {
    const starter = (ends) => trialTeacher({ teacherTrialKind: 'papers', teacherTrialEndsAt: ends })
    expect(resolvePlanEnding(starter(null), { now: NOW })).toBeNull()
    const before = planEndingCopy(resolvePlanEnding(starter(at(1)), { now: NOW }))
    expect(before.heading).toBe('Your free downloads close tomorrow')
    const after = planEndingCopy(resolvePlanEnding(starter(at(-1)), { now: NOW }))
    expect(after.heading).toBe('Your Free starter is finished')
    for (const copy of [before, after]) expect(Object.values(copy).join(' ')).not.toMatch(/trial/i)
  })

  it('a trial and a paid plan never share a "shown" mark', () => {
    const r = resolvePlanEnding(trialTeacher(), { now: NOW })
    expect(r.key.startsWith('trial:')).toBe(true)
  })
})

describe('the pop-up', () => {
  it('shows for a teacher whose plan ends tomorrow', () => {
    settleBudget()
    mockProfile = teacher({ teacherPlanExpiresAt: new Date(Date.now() + DAY) })
    renderAt()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // The site's focus rule sets position: relative on a focused button.
    expect(screen.getByRole('button', { name: 'Close' })).toHaveStyle({ position: 'absolute' })
    expect(screen.getByRole('heading')).toHaveTextContent(/Your Pro plan ends (tomorrow|today)/)
  })

  it('Renew now opens the subscription page with the checkout', async () => {
    settleBudget()
    mockProfile = teacher({ teacherPlanExpiresAt: new Date(Date.now() + DAY) })
    renderAt()
    await userEvent.click(screen.getByRole('button', { name: 'Renew now' }))
    expect(lastLocation.pathname).toBe('/teacher/subscription')
    expect(lastLocation.state).toEqual({ planId: 'pro_monthly' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Remind me later closes it, and the same step does not come back', async () => {
    settleBudget()
    mockProfile = learner({ subscriptionExpiry: new Date(Date.now() + 2.5 * DAY) })
    const first = renderAt()
    await userEvent.click(screen.getByRole('button', { name: 'Remind me later' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()
    interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
    settleBudget()
    renderAt()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('stays away while the budget says not now (app just opened)', () => {
    interruptionBudget.__reset({ appOpenAt: Date.now() })
    settleBudget()
    mockProfile = learner({ subscriptionExpiry: new Date(Date.now() + 2.5 * DAY) })
    renderAt()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('waits until the budget allows, then shows', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    try {
      interruptionBudget.__reset({ appOpenAt: Date.now() })
      settleBudget()
      mockProfile = learner({ subscriptionExpiry: new Date(Date.now() + 2.5 * DAY) })
      renderAt()
      expect(screen.queryByRole('dialog')).toBeNull()
      act(() => { vi.advanceTimersByTime(16_000) })
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('stays quiet on the subscription page itself', () => {
    settleBudget()
    mockProfile = teacher({ teacherPlanExpiresAt: new Date(Date.now() + DAY) })
    renderAt('/teacher/subscription')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('nothing for a learner with no paid plan', () => {
    settleBudget()
    mockProfile = { role: 'learner' }
    renderAt()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
