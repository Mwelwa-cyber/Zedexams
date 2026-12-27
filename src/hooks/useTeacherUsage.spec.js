import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'

// useTeacherUsage subscribes to the teacher's monthly usage-meter doc and
// projects it into the dashboard widget's shape: per-feature used/caps, the
// daily cap, today's count, and the reset countdown. The caps are resolved
// from the LIVE plan (userProfile), NOT the meter doc's frozen snapshot —
// that staleness fix is the whole reason the projection lives here, so it is
// the main thing pinned below. Super-admins bypass the meter entirely.
//
// firebase/config + firestore are mocked (no network); the real teacherPlans
// catalogue + permissions run so the plan→caps mapping is exercised for real.

const onSnapshot = vi.fn()
vi.mock('../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db, path) => ({ path }),
  onSnapshot: (...args) => onSnapshot(...args),
}))
vi.mock('../contexts/AuthContext', () => ({ useAuth: vi.fn() }))

import { useAuth } from '../contexts/AuthContext'
import { useTeacherUsage } from './useTeacherUsage.js'

// Today's UTC day key, matching the hook's yyyymmdd().
function todayKey(d = new Date()) {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}${m}${day}`
}

// Capture the onSnapshot success + error callbacks so tests can drive them.
let nextCb
let errCb
const unsub = vi.fn()

beforeEach(() => {
  onSnapshot.mockReset()
  unsub.mockClear()
  nextCb = null
  errCb = null
  onSnapshot.mockImplementation((_ref, onNext, onError) => {
    nextCb = onNext
    errCb = onError
    return unsub
  })
})

function setPlan(profile) {
  useAuth.mockReturnValue({ userProfile: profile })
}

const snap = (data) => ({ exists: () => data !== null, data: () => data })

describe('useTeacherUsage', () => {
  it('returns an empty, non-loading state when no uid is given', () => {
    setPlan({ teacherPlan: 'free' })
    const { result } = renderHook(() => useTeacherUsage(null))
    expect(result.current).toEqual({ loading: false, data: null, error: null })
    expect(onSnapshot).not.toHaveBeenCalled()
  })

  it('starts in a loading state before the snapshot arrives', () => {
    setPlan({ teacherPlan: 'free' })
    const { result } = renderHook(() => useTeacherUsage('t1'))
    expect(result.current.loading).toBe(true)
    expect(onSnapshot).toHaveBeenCalledTimes(1)
  })

  it('projects a free-plan meter: what was made this month, and nothing more to make with AI', () => {
    setPlan({ teacherPlan: 'free' })
    const { result } = renderHook(() => useTeacherUsage('t1'))
    act(() => nextCb(snap({ counters: { lesson_plan: 2, worksheet: 1 } })))

    const { data } = result.current
    expect(result.current.loading).toBe(false)
    expect(data.plan).toBe('free')
    expect(data.planLabel).toBe('Free')
    expect(data.used.plans).toBe(2)
    expect(data.used.worksheets).toBe(1)
    expect(Object.values(data.caps).every((n) => n === 0)).toBe(true)
    expect(data.daily).toBe(0)
    expect(data.total).toBe(false)
  })

  it('uses the LIVE plan for caps even when the meter doc snapshot is stale', () => {
    // Teacher upgraded to pro mid-month; the meter doc still says free.
    setPlan({ teacherPlan: 'pro' })
    const { result } = renderHook(() => useTeacherUsage('t1'))
    act(() => nextCb(snap({ plan: 'free', counters: { lesson_plan: 10 } })))

    expect(result.current.data.plan).toBe('pro')
    expect(result.current.data.planLabel).toBe('Pro')
    expect(result.current.data.caps.plans).toBe(40) // pro lesson_plan, not free's 2
    expect(result.current.data.daily).toBe(10)
  })

  it('shows a trial teacher the TRIAL allowance, not the Pro month', () => {
    setPlan({ teacherPlan: 'trial', teacherTrialEndsAt: new Date(Date.now() + 2 * 86400000) })
    const { result } = renderHook(() => useTeacherUsage('t1'))
    act(() => nextCb(snap({ counters: { lesson_plan: 1 } })))

    expect(result.current.data.plan).toBe('trial')
    expect(result.current.data.planLabel).toBe('Trial')
    expect(result.current.data.used.plans).toBe(1)
    expect(result.current.data.caps.plans).toBe(2) // trial lesson_plan, not Pro's 40
    expect(result.current.data.caps.schemes).toBe(1) // trial scheme_of_work, not Pro's 6
    expect(result.current.data.daily).toBe(6)
  })

  it('counts the Free starter on its own meter, in total', () => {
    setPlan({ teacherPlan: 'trial', teacherTrialKind: 'papers', teacherTrialEndsAt: null })
    const { result } = renderHook(() => useTeacherUsage('t1'))
    expect(onSnapshot.mock.calls[0][0].path).toBe('usageMeters/t1/periods/starter')
    act(() => nextCb(snap({ counters: { lesson_plan: 1 }, daily: { date: todayKey(), count: 1 } })))
    expect(result.current.data).toMatchObject({ plan: 'trial', planLabel: 'Free starter', total: true, daily: null, resetDays: null })
    expect(result.current.data.caps).toMatchObject({ plans: 2, schemes: 1, assessments: 1, worksheets: 0 })
    expect(result.current.data.used.plans).toBe(1)
  })

  it('shows no count between two meters when the starter begins', () => {
    setPlan({ teacherPlan: 'free' })
    const { result, rerender } = renderHook(() => useTeacherUsage('t1'))
    act(() => nextCb(snap({ counters: { lesson_plan: 2 } })))
    expect(result.current.data.used.plans).toBe(2)
    setPlan({ teacherPlan: 'trial', teacherTrialKind: 'papers', teacherTrialEndsAt: null })
    rerender()
    // Last month's 2 must not read as 2 starter papers already made.
    expect(result.current).toMatchObject({ loading: true, data: null })
    act(() => nextCb(snap(null)))
    expect(result.current.data.used.plans).toBe(0)
  })

  it('counts today only when the daily date matches the current UTC day', () => {
    setPlan({ teacherPlan: 'pro' })
    const { result, rerender } = renderHook(() => useTeacherUsage('t1'))

    act(() => nextCb(snap({ daily: { date: todayKey(), count: 4 } })))
    expect(result.current.data.today).toBe(4)

    // A stale daily block (yesterday) reads as nothing generated today.
    act(() => nextCb(snap({ daily: { date: '19990101', count: 9 } })))
    rerender()
    expect(result.current.data.today).toBe(0)
  })

  it('treats a missing meter doc as all-zero usage with live caps intact', () => {
    setPlan({ teacherPlan: 'pro' })
    const { result } = renderHook(() => useTeacherUsage('t1'))
    act(() => nextCb(snap(null))) // doc does not exist

    expect(result.current.data.used.plans).toBe(0)
    expect(result.current.data.caps.plans).toBe(40) // still resolved from pro
    expect(result.current.data.today).toBe(0)
  })

  it('bypasses the meter for super-admins (admin caps, no Free chip)', () => {
    setPlan({ role: 'admin' })
    const { result } = renderHook(() => useTeacherUsage('t1'))
    act(() => nextCb(snap({ counters: { assessment: 3 } })))

    const { data } = result.current
    expect(data.plan).toBe('max')
    expect(data.planLabel).toBe('Admin')
    expect(data.used.assessments).toBe(3) // assessment counter feeds the Test Papers row
    expect(data.caps.assessments).toBe(99999) // admin unlimited cap
    expect(data.daily).toBe(99999)
  })

  it('surfaces a snapshot error as { loading:false, data:null, error }', () => {
    setPlan({ teacherPlan: 'free' })
    const { result } = renderHook(() => useTeacherUsage('t1'))
    const boom = new Error('permission denied')
    act(() => errCb(boom))

    expect(result.current).toEqual({ loading: false, data: null, error: boom })
  })

  it('moves to the new month when a screen is left open past the reset', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2027-01-31T12:00:00Z'))
      setPlan({ teacherPlan: 'free' })
      const { result } = renderHook(() => useTeacherUsage('t1'))
      expect(onSnapshot.mock.calls[0][0].path).toBe('usageMeters/t1/periods/202701')
      act(() => nextCb(snap({ counters: { lesson_plan: 2 } })))
      expect(result.current.data.used.plans).toBe(2)

      vi.setSystemTime(new Date('2027-02-01T07:00:00Z'))
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      expect(result.current.data.used.plans).toBe(0)
      expect(onSnapshot.mock.calls.at(-1)[0].path).toBe('usageMeters/t1/periods/202702')
    } finally {
      vi.useRealTimers()
    }
  })

  it('unsubscribes on unmount', () => {
    setPlan({ teacherPlan: 'free' })
    const { unmount } = renderHook(() => useTeacherUsage('t1'))
    unmount()
    expect(unsub).toHaveBeenCalledTimes(1)
  })
})
