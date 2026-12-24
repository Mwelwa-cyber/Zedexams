/**
 * PROMPT 10b system states — the shell's connectivity chrome and the
 * layout's error boundary. What needs a DOM here is the promises:
 * the shell adds no offline line of its own (the app's one offline pill
 * speaks for every page, operator's pick 2026-12-20),
 * the "Back online" toast fires only on a real offline→online
 * transition (being online is not news), and a page that crashes shows
 * the prototype's error card INSIDE the chrome — navigation still
 * mounted, Try again and Go to Home both live.
 */
import { Suspense, lazy } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
// The shell reads the profile for one thing only — telling the tab bar who it
// is drawing for, so a teacher on the public /papers route is not offered a
// Home tab that refuses them. A signed-out visitor is the neutral case for
// every assertion in this file, and gets the full four tabs.
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: null, userProfile: null }),
}))
vi.mock('../../../utils/clientErrorReporting', () => ({ reportClientError: vi.fn() }))
vi.mock('../../../utils/swRecovery', () => ({
  isChunkLoadError: () => false,
  recoverFromChunkError: vi.fn(),
  handleChunkLoadFailure: vi.fn(),
}))

import LearnerShell from './LearnerShell'
import LearnerLayout from './LearnerLayout'
import { tapClock } from '../../../shared/hooks/useTapGuard.js'

function setNavigatorOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { value, configurable: true })
}

function goOffline() {
  setNavigatorOnline(false)
  fireEvent(window, new Event('offline'))
}

function goOnline() {
  setNavigatorOnline(true)
  fireEvent(window, new Event('online'))
}

beforeEach(() => setNavigatorOnline(true))
afterEach(() => setNavigatorOnline(true))

function mountShell() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <LearnerShell><div>PAGE</div></LearnerShell>
    </MemoryRouter>,
  )
}

describe('LearnerShell connectivity states', () => {
  // There used to be a second "You’re offline — showing saved data" line here,
  // on top of the app-wide bar and the corner pill: three notices at once. The
  // app's corner pill (OfflineIndicator) is now the only one.
  it('adds no offline line of its own while offline', () => {
    mountShell()
    act(() => goOffline())
    expect(screen.queryByText(/offline/i)).toBeNull()
    act(() => goOnline())
  })

  it('toasts "Back online" only after a real offline→online transition', () => {
    vi.useFakeTimers()
    try {
      mountShell()
      // Being online on mount is the normal state, not news.
      expect(screen.queryByText(/Back online/)).toBeNull()
      act(() => goOffline())
      expect(screen.queryByText(/Back online/)).toBeNull()
      act(() => goOnline())
      expect(screen.getByText(/Back online/)).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(4500))
      expect(screen.queryByText(/Back online/)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('LearnerLayout error boundary', () => {
  let shouldThrow

  function Bomb() {
    if (shouldThrow) throw new Error('boom')
    return <div>RECOVERED PAGE</div>
  }

  function mountWithBomb() {
    return render(
      <MemoryRouter initialEntries={['/quizzes']}>
        <Routes>
          <Route element={<LearnerLayout />}>
            <Route path="/quizzes" element={<Bomb />} />
            <Route path="/dashboard" element={<div>HOME PAGE</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
  }

  beforeEach(() => {
    shouldThrow = true
    // The boundary logs the caught error; keep the test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => vi.restoreAllMocks())

  it('shows the error card inside the chrome, navigation still mounted', () => {
    mountWithBomb()
    expect(screen.getByText('Oops — something went wrong')).toBeInTheDocument()
    expect(screen.getByText(/your progress is safe/)).toBeInTheDocument()
    // The 4-tab navigation survives the crash.
    expect(screen.getByRole('link', { name: /Home/ })).toBeInTheDocument()
  })

  it('Try again re-renders the page', () => {
    mountWithBomb()
    shouldThrow = false
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(screen.getByText('RECOVERED PAGE')).toBeInTheDocument()
  })

  it('Go to Home leaves the broken page and recovers', () => {
    mountWithBomb()
    shouldThrow = false
    fireEvent.click(screen.getByRole('button', { name: 'Go to Home' }))
    expect(screen.getByText('HOME PAGE')).toBeInTheDocument()
    expect(screen.queryByText('Oops — something went wrong')).toBeNull()
  })
})

describe('a double tap opens a page once', () => {
  // The next page never arrives, as on a slow phone, so the old one stays up.
  const Never = lazy(() => new Promise(() => {}))
  function Cards() {
    const navigate = useNavigate()
    return (
      <>
        <button type="button" onClick={() => navigate('/note')}>Open note</button>
        <Link to="/other">Other page</Link>
      </>
    )
  }
  let now = 1000
  let steps = 0
  beforeEach(() => {
    now = 1000
    vi.spyOn(tapClock, 'now').mockImplementation(() => now)
    window.history.replaceState(null, '', '/dashboard')
    steps = window.history.length
    render(
      <BrowserRouter>
        <LearnerShell>
          <Suspense fallback={null}>
            <Routes>
              <Route path="/dashboard" element={<Cards />} />
              <Route path="/note" element={<Never />} />
              <Route path="/other" element={<Never />} />
            </Routes>
          </Suspense>
        </LearnerShell>
      </BrowserRouter>,
    )
  })
  afterEach(() => vi.restoreAllMocks())

  it('drops the second tap, so one Back is enough', () => {
    const card = screen.getByRole('button', { name: 'Open note' })
    fireEvent.click(card)
    now += 150
    fireEvent.click(card)
    expect(window.location.pathname).toBe('/note')
    expect(window.history.length).toBe(steps + 1)
  })

  it('still lets a learner tap something else a moment later', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Open note' }))
    now += 900
    fireEvent.click(screen.getByRole('link', { name: 'Other page' }))
    expect(window.location.pathname).toBe('/other')
  })
})
