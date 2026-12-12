import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor, act } from '@testing-library/react'

const logout = vi.fn()
let mockUser
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: mockUser, logout }),
}))

const syncLoginSession = vi.fn(async () => 'sess-1')
const forgetStoredSession = vi.fn()
let onRevoked
const unwatch = vi.fn()
const watchSessionRevocation = vi.fn((uid, id, cb) => { onRevoked = cb; return unwatch })
vi.mock('../../../services/loginSessions', () => ({
  syncLoginSession: (...a) => syncLoginSession(...a),
  forgetStoredSession: (...a) => forgetStoredSession(...a),
  watchSessionRevocation: (...a) => watchSessionRevocation(...a),
}))

import useLoginSessionRecorder from './useLoginSessionRecorder'

function Probe() {
  useLoginSessionRecorder()
  return null
}

beforeEach(() => {
  vi.clearAllMocks()
  mockUser = { uid: 'u1', metadata: { lastSignInTime: 'Sat, 05 Dec 2026 00:21:45 GMT' } }
})
afterEach(() => vi.useRealTimers())

describe('useLoginSessionRecorder', () => {
  it('records the sign-in and watches this session for a remote removal', async () => {
    render(<Probe />)
    await waitFor(() => expect(watchSessionRevocation).toHaveBeenCalledWith('u1', 'sess-1', expect.any(Function)))
    expect(syncLoginSession).toHaveBeenCalledWith(mockUser)
  })

  it('signs this device out — and forgets the stored session — when another device removes it', async () => {
    render(<Probe />)
    await waitFor(() => expect(onRevoked).toBeTypeOf('function'))
    onRevoked()
    expect(forgetStoredSession).toHaveBeenCalled()
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('does nothing when signed out', () => {
    mockUser = null
    render(<Probe />)
    expect(syncLoginSession).not.toHaveBeenCalled()
  })

  it('a failing record never throws into the app', async () => {
    syncLoginSession.mockRejectedValueOnce(new Error('rules said no'))
    render(<Probe />)
    await waitFor(() => expect(syncLoginSession).toHaveBeenCalled())
    expect(logout).not.toHaveBeenCalled()
  })

  it('stops watching on unmount', async () => {
    const { unmount } = render(<Probe />)
    await waitFor(() => expect(watchSessionRevocation).toHaveBeenCalled())
    unmount()
    expect(unwatch).toHaveBeenCalled()
  })

  it('keeps the heartbeat going while the app stays open', async () => {
    vi.useFakeTimers()
    render(<Probe />)
    await act(async () => { await Promise.resolve() })
    const first = syncLoginSession.mock.calls.length
    await act(async () => { vi.advanceTimersByTime(15 * 60 * 1000 + 10) })
    expect(syncLoginSession.mock.calls.length).toBeGreaterThan(first)
  })
})
