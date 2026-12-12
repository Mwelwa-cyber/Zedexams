import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const NOW = Date.now()
const MIN = 60 * 1000

const doc = (id, o = {}) => ({
  id,
  data: {
    deviceId: `device-${id}-padding`, browser: 'Chrome', os: 'Windows', deviceKind: 'desktop',
    native: false, method: 'password',
    signedInAt: NOW - 60 * MIN, lastSeenAt: NOW - MIN, endedAt: null, revokedAt: null, ...o,
  },
})

let mockDocs
const listLoginSessions = vi.fn(async () => mockDocs)
const revokeLoginSession = vi.fn(async () => {})
const revokeLoginSessions = vi.fn(async () => 0)

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' } }),
}))
vi.mock('../../../services/loginSessions', () => ({
  getCurrentSessionId: () => 'here',
  listLoginSessions: (...a) => listLoginSessions(...a),
  revokeLoginSession: (...a) => revokeLoginSession(...a),
  revokeLoginSessions: (...a) => revokeLoginSessions(...a),
}))

import LoginActivitySections from './LoginActivitySections'

beforeEach(() => {
  vi.clearAllMocks()
  mockDocs = [
    doc('here'),
    doc('phone', {
      deviceKind: 'phone', os: 'Android', browser: 'Samsung Internet',
      signedInAt: NOW - 3 * 24 * 60 * MIN, lastSeenAt: NOW - 3 * 60 * MIN,
    }),
    doc('gone', { signedInAt: NOW - 9 * 24 * 60 * MIN, endedAt: NOW - 8 * 24 * 60 * MIN }),
  ]
})

describe('LoginActivitySections', () => {
  it('lists active devices (this one marked) and a history that includes ended sign-ins', async () => {
    render(<LoginActivitySections />)
    await screen.findByRole('heading', { name: 'Active devices' })
    // The current device is marked in BOTH lists (Active devices and Login history).
    await waitFor(() => expect(screen.getAllByText('This device', { selector: '.tset-row__soon' })).toHaveLength(2))
    // Active list: this device + the phone; the ended session is not offered a Sign out.
    expect(screen.getAllByRole('button', { name: /^Sign out (?!all)/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Sign out Samsung Internet on Android' })).toBeTruthy()
    // History keeps the ended one, with its verdict.
    expect(screen.getByText('Signed out')).toBeTruthy()
  })

  it('signs a device out, says when it takes effect, and reloads', async () => {
    render(<LoginActivitySections />)
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out Samsung Internet on Android' }))
    await waitFor(() => expect(revokeLoginSession).toHaveBeenCalledWith('u1', 'phone'))
    await screen.findByText(/signed out the next time it is online/)
    expect(listLoginSessions).toHaveBeenCalledTimes(2)
  })

  it('"Sign out all other devices" revokes every non-current active session', async () => {
    render(<LoginActivitySections />)
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out all other devices (1)' }))
    await waitFor(() => expect(revokeLoginSessions).toHaveBeenCalledWith('u1', ['phone']))
  })

  it('a failed read says so and offers a retry — it is never an empty "no devices" list', async () => {
    listLoginSessions.mockRejectedValueOnce(new Error('boom'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<LoginActivitySections />)
    const alerts = await screen.findAllByRole('alert')
    expect(alerts.length).toBe(2)
    expect(screen.queryByText(/No devices recorded yet/)).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0])
    await screen.findAllByText('This device', { selector: '.tset-row__soon' })
  })

  it('an account with no record yet says so honestly', async () => {
    mockDocs = []
    render(<LoginActivitySections />)
    await screen.findByText(/No devices recorded yet/)
    expect(screen.getByText('No sign-ins recorded yet.')).toBeTruthy()
  })
})
