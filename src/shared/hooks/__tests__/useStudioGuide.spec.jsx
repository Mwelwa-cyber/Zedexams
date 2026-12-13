import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useStudioGuide } from '../useStudioGuide.js'
import { studioGuideKey, STUDIO_GUIDE_SEEN } from '../../utils/studioGuideCore.js'

const KEY = studioGuideKey('lesson_plan')

describe('useStudioGuide', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('opens by itself on a first visit and records it at once', () => {
    const { result } = renderHook(() => useStudioGuide('lesson_plan'))
    expect(result.current.open).toBe(true)
    // Recorded on OPEN, not on close: a refresh must not bring it back.
    expect(window.localStorage.getItem(KEY)).toBe(STUDIO_GUIDE_SEEN)
  })

  it('stays closed on the next visit', () => {
    renderHook(() => useStudioGuide('lesson_plan')).unmount()
    const { result } = renderHook(() => useStudioGuide('lesson_plan'))
    expect(result.current.open).toBe(false)
  })

  it('a blocked first visit stays closed and is NOT recorded as seen', () => {
    const blocked = renderHook(() => useStudioGuide('lesson_plan', { blocked: true }))
    expect(blocked.result.current.open).toBe(false)
    expect(window.localStorage.getItem(KEY)).toBeNull()
    blocked.unmount()
    // So the teacher still meets it on their first blank visit.
    const { result } = renderHook(() => useStudioGuide('lesson_plan'))
    expect(result.current.open).toBe(true)
  })

  it('opens and closes on request, whatever was seen before', () => {
    window.localStorage.setItem(KEY, STUDIO_GUIDE_SEEN)
    const { result } = renderHook(() => useStudioGuide('lesson_plan'))
    expect(result.current.open).toBe(false)
    act(() => result.current.openGuide())
    expect(result.current.open).toBe(true)
    act(() => result.current.closeGuide())
    expect(result.current.open).toBe(false)
  })

  it('one studio having been seen does not silence another', () => {
    window.localStorage.setItem(KEY, STUDIO_GUIDE_SEEN)
    const { result } = renderHook(() => useStudioGuide('assessment'))
    expect(result.current.open).toBe(true)
  })
})
