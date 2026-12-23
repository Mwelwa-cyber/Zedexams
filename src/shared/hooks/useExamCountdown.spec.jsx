import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useExamCountdown } from './useExamCountdown'

describe('useExamCountdown', () => {
  it('never reports 0 seconds when a clock with time left starts', () => {
    const seen = []
    const onExpire = vi.fn()
    const { rerender } = renderHook(({ endTime, active }) => {
      const { timeLeft } = useExamCountdown({ endTime, active, onExpire })
      if (active) seen.push(timeLeft)
    }, { initialProps: { endTime: null, active: false } })

    rerender({ endTime: Date.now() + 600_000, active: true })

    expect(seen.length).toBeGreaterThan(0)
    expect(Math.min(...seen)).toBeGreaterThan(590)
    expect(onExpire).not.toHaveBeenCalled()
  })

  it('reports 0 and expires once for a deadline already passed', () => {
    const onExpire = vi.fn()
    const { result } = renderHook(() =>
      useExamCountdown({ endTime: Date.now() - 1000, active: true, onExpire }))
    expect(result.current.timeLeft).toBe(0)
    expect(onExpire).toHaveBeenCalledTimes(1)
  })
})
