/**
 * A tapped push notification in the Android app opens its page, once sign-in
 * has settled, for the right person, with Home behind it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

const h = vi.hoisted(() => ({ auth: {}, tap: null, listeners: 0, retained: null }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => h.auth }))
vi.mock('../utils/runtime', () => ({
  isNativePlatform: () => true,
  nativePlugin: (name) => (name === 'FirebaseMessaging' ? {
    addListener: async (event, fn) => {
      if (event !== 'notificationActionPerformed') return { remove() {} }
      h.listeners += 1
      h.tap = fn
      if (h.retained) fn(h.retained)
      return { remove() { h.tap = null } }
    },
  } : null),
}))

import NotificationLinkListener from './NotificationLinkListener'
import { useActivity } from '../services/entitlements/activity'

const signedIn = { currentUser: { uid: 'u1' }, userProfile: { role: 'learner' }, loading: false, authReady: true }
const starting = { currentUser: null, userProfile: null, loading: true, authReady: false }
let back
function Where() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  back = () => navigate(-1)
  return <p data-testid="at">{pathname}{search}</p>
}
const Quiz = () => { useActivity('quiz_active'); return null }
const app = (start) => (
  <MemoryRouter initialEntries={[start]}>
    <NotificationLinkListener />
    <Where />
    <Routes>
      <Route path="/" element={h.auth.currentUser ? <Navigate to="/dashboard" replace /> : null} />
      <Route path="/take-quiz" element={<Quiz />} />
      <Route path="*" element={null} />
    </Routes>
  </MemoryRouter>
)
const message = (link, extra) => ({ actionId: 'tap', notification: { id: `m-${Math.random()}`, data: { link, ...extra } } })
const at = () => screen.getByTestId('at').textContent

beforeEach(() => { h.auth = signedIn; h.retained = null; h.listeners = 0; localStorage.clear() })
afterEach(() => vi.restoreAllMocks())

describe('a tapped push in the app', () => {
  it('that started the app waits for sign-in, then opens with Home behind it', async () => {
    h.auth = starting
    h.retained = message('https://zedexams.com/quiz/q1?mode=exam')
    const { rerender } = render(app('/'))
    await act(async () => {})
    expect(at()).toBe('/')
    h.auth = signedIn
    rerender(app('/'))
    await waitFor(() => expect(at()).toBe('/quiz/q1?mode=exam'))
    act(() => back())
    expect(at()).toBe('/dashboard')
    expect(h.listeners).toBe(1)
  })

  it('opens over the page that is up, and listens once', async () => {
    render(app('/notes'))
    act(() => h.tap(message('/daily')))
    await waitFor(() => expect(at()).toBe('/daily'))
    act(() => h.tap(message('/my-subscription')))
    await waitFor(() => expect(at()).toBe('/my-subscription'))
    expect(h.listeners).toBe(1)
  })

  it('asks in the middle of a quiz, so its answers are not lost', async () => {
    render(app('/take-quiz'))
    await waitFor(() => expect(h.listeners).toBe(1))
    await act(async () => h.tap(message('https://zedexams.com/games/bee')))
    expect(at()).toBe('/take-quiz')
    fireEvent.click(await screen.findByRole('button', { name: 'Stay here' }))
    expect(at()).toBe('/take-quiz')
    await act(async () => h.tap(message('/games/bee')))
    fireEvent.click(screen.getByRole('button', { name: 'Open the page' }))
    expect(at()).toBe('/games/bee')
  })

  it.each([
    ['another site', message('https://example.com/daily')],
    ['no link', message(undefined)],
    ['a message for another account on this phone', message('/daily', { uid: 'someone-else' })],
  ])('stays where it is: %s', async (_name, tap) => {
    render(app('/notes'))
    await act(async () => h.tap(tap))
    expect(at()).toBe('/notes')
  })

  it('drops the tap when nobody is signed in, also for the next person', async () => {
    h.auth = { currentUser: null, userProfile: null, loading: false, authReady: true }
    h.retained = message('/daily')
    const { rerender } = render(app('/login'))
    await act(async () => {})
    h.auth = signedIn
    rerender(app('/login'))
    await act(async () => {})
    expect(at()).toBe('/login')
  })

  it('does not follow the same message again when Android hands it back', async () => {
    const tap = message('/daily')
    h.retained = tap
    const first = render(app('/notes'))
    await waitFor(() => expect(at()).toBe('/daily'))
    first.unmount()
    render(app('/notes'))
    await act(async () => {})
    expect(at()).toBe('/notes')
  })
})
