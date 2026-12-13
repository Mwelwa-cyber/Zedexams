import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import PresenceHeartbeat from './PresenceHeartbeat'
import { PRESENCE_HEARTBEAT_MS } from '../../shared/utils/presenceCore'

const h = vi.hoisted(() => ({ currentUser: { uid: 'u1' }, mark: vi.fn(async () => true) }))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: h.currentUser }) }))
vi.mock('../../services/presence', () => ({ markPresent: (...a) => h.mark(...a) }))

let visibility = 'visible'
describe('PresenceHeartbeat', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    h.mark.mockClear()
    h.currentUser = { uid: 'u1' }
    visibility = 'visible'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  })
  afterEach(() => { vi.useRealTimers() })

  it('stamps on sign-in and again every heartbeat while the tab is visible', () => {
    render(<PresenceHeartbeat />)
    expect(h.mark).toHaveBeenCalledWith('u1')
    expect(h.mark).toHaveBeenCalledTimes(1)
    act(() => { vi.advanceTimersByTime(PRESENCE_HEARTBEAT_MS) })
    expect(h.mark).toHaveBeenCalledTimes(2)
  })

  it('stamps nothing while the tab is hidden, and stamps when it comes back', () => {
    render(<PresenceHeartbeat />)
    visibility = 'hidden'
    act(() => { vi.advanceTimersByTime(PRESENCE_HEARTBEAT_MS * 3) })
    expect(h.mark).toHaveBeenCalledTimes(1)
    visibility = 'visible'
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(h.mark).toHaveBeenCalledTimes(2)
  })

  it('stamps nothing when signed out', () => {
    h.currentUser = null
    render(<PresenceHeartbeat />)
    act(() => { vi.advanceTimersByTime(PRESENCE_HEARTBEAT_MS * 2) })
    expect(h.mark).not.toHaveBeenCalled()
  })
})
