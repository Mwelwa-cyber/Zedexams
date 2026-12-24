import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'

let answer
vi.mock('firebase/firestore', () => ({
  collection: () => ({}), query: () => ({}), where: () => null,
  getDocs: () => new Promise((resolve) => { answer = resolve }),
}))
vi.mock('../firebase/config', () => ({ db: {} }))

import useExamTimetables from './useExamTimetables'
import { FALLBACK_TIMETABLES } from '../config/examTimetable2026'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useExamTimetables', () => {
  it('shows the bundled timetable when the connection stalls, then the live one', async () => {
    const { result } = renderHook(() => useExamTimetables(7))
    expect(result.current.loading).toBe(true)
    act(() => vi.advanceTimersByTime(2100))
    expect(result.current).toMatchObject({ loading: false, usedFallback: true, active: { year: 2026 } })
    const live = { ...FALLBACK_TIMETABLES.find((t) => t.grade === 7), year: 2027, active: true }
    await act(async () => answer({ docs: [{ id: 'x', data: () => live }] }))
    expect(result.current).toMatchObject({ loading: false, usedFallback: false, active: { year: 2027 } })
  })
})
