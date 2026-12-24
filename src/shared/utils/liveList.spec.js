import { describe, it, expect, vi, afterEach } from 'vitest'
import { settleBlind } from './liveList'

const list = (n, fromCache) => ({ docs: Array(n).fill({}), empty: n === 0, metadata: { fromCache } })
const one = (there, fromCache) => ({ exists: () => there, metadata: { fromCache } })

afterEach(() => vi.useRealTimers())

describe('settleBlind', () => {
  it('waits before it calls an empty answer from the device a failure', () => {
    vi.useFakeTimers()
    const rows = vi.fn(); const blind = vi.fn()
    const s = settleBlind(rows, blind, 1000)
    s.next(list(0, true))
    s.next(list(0, true))
    expect(rows).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(blind).toHaveBeenCalledTimes(1)
    // The connection came back: the real answer still arrives.
    s.next(list(0, false))
    expect(rows).toHaveBeenCalledTimes(1)
  })

  it('believes the server when it says empty, and shows saved rows at once', () => {
    vi.useFakeTimers()
    const rows = vi.fn(); const blind = vi.fn()
    const s = settleBlind(rows, blind, 1000)
    s.next(list(0, true))
    s.next(list(0, false))
    s.next(list(3, true))
    vi.advanceTimersByTime(5000)
    expect(rows).toHaveBeenCalledTimes(2)
    expect(blind).not.toHaveBeenCalled()
  })

  it('treats one missing document the same way, and stops when asked', () => {
    vi.useFakeTimers()
    const rows = vi.fn(); const blind = vi.fn()
    const s = settleBlind(rows, blind, 1000)
    s.next(one(true, true))
    expect(rows).toHaveBeenCalledTimes(1)
    s.next(one(false, true))
    s.stop()
    vi.advanceTimersByTime(5000)
    expect(blind).not.toHaveBeenCalled()
    s.next(one(false, false))
    expect(rows).toHaveBeenCalledTimes(2)
  })
})
