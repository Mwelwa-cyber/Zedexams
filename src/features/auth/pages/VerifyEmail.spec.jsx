/**
 * Tests for the /verify-email gate page.
 *
 * Invariants:
 *   1. Renders ONLY for a signed-in, unverified user — verified users are
 *      redirected to state.from / their role landing, signed-out to /login,
 *      and the transient emailVerified===null state shows the loader (never
 *      a redirect, so refreshes don't bounce).
 *   2. "I have verified my email" runs the context's refreshEmailVerification
 *      (reload + token refresh + mirror write) and shows the not-verified-yet
 *      copy on failure.
 *   3. Resend has a 60s cooldown and maps auth/too-many-requests to friendly
 *      copy.
 *   4. "Use a different email" and "Sign out" both end the session.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}))

const mockAsk = vi.fn()
vi.mock('../../../utils/ageGateService', () => ({
  sendGuardianConsentRequest: (...a) => mockAsk(...a),
}))

import { useAuth } from '../../../contexts/AuthContext'
import VerifyEmail from './VerifyEmail'

const mockRefresh = vi.fn()
const mockResend = vi.fn()
const mockLogout = vi.fn()

function setAuth(overrides = {}) {
  useAuth.mockReturnValue({
    currentUser: { uid: 'u1', email: 'amina@example.zm', emailVerified: false },
    userProfile: { id: 'u1', role: 'learner' },
    loading: false,
    authReady: true,
    emailVerified: false,
    refreshEmailVerification: mockRefresh,
    resendVerificationEmail: mockResend,
    logout: mockLogout,
    ...overrides,
  })
}

const signupFlow = () => JSON.parse(sessionStorage.getItem('zedexams:signup') || 'null')

function LandingProbe() {
  return <div data-testid="landing" />
}

function FromProbe() {
  const location = useLocation()
  return <div data-testid="from-page">{location.pathname}</div>
}

function page(state) {
  return (
    <MemoryRouter initialEntries={[{ pathname: '/verify-email', state }]}>
      <Routes>
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/login" element={<div data-testid="login-page" />} />
        <Route path="/register" element={<div data-testid="register-page" />} />
        <Route path="/dashboard" element={<LandingProbe />} />
        <Route path="/teacher/quiz-studio" element={<FromProbe />} />
      </Routes>
    </MemoryRouter>
  )
}

function renderPage({ state } = {}) {
  return render(page(state))
}

beforeEach(() => {
  vi.clearAllMocks()
  // The page auto-polls on mount; default it to "still unverified".
  mockRefresh.mockResolvedValue(false)
  mockResend.mockResolvedValue(undefined)
  mockLogout.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('VerifyEmail — guard block', () => {
  it('renders the gate for a signed-in unverified user, showing their email', () => {
    setAuth()
    renderPage()
    expect(screen.getByRole('heading', { name: /verify your email/i })).toBeInTheDocument()
    expect(screen.getByText(/amina@example\.zm/)).toBeInTheDocument()
  })

  it('redirects a signed-out visitor to /login', () => {
    setAuth({ currentUser: null, emailVerified: null })
    renderPage()
    expect(screen.getByTestId('login-page')).toBeInTheDocument()
  })

  it('redirects a verified user to their role landing when there is no state.from', () => {
    setAuth({ currentUser: { uid: 'u1', emailVerified: true }, emailVerified: true })
    renderPage()
    expect(screen.getByTestId('landing')).toBeInTheDocument()
  })

  it('redirects a verified user back to state.from (deep-link survives verification)', () => {
    setAuth({ currentUser: { uid: 'u1', emailVerified: true }, emailVerified: true })
    renderPage({ state: { from: { pathname: '/teacher/quiz-studio' } } })
    expect(screen.getByTestId('from-page')).toHaveTextContent('/teacher/quiz-studio')
  })

  it('shows the loader (no redirect) while verification state is unknown', () => {
    setAuth({ emailVerified: null })
    renderPage()
    expect(screen.getByText(/restoring your session/i)).toBeInTheDocument()
    expect(screen.queryByTestId('login-page')).not.toBeInTheDocument()
  })
})

describe('VerifyEmail — actions', () => {
  it('"I have verified" → refresh returns false → shows the not-verified-yet copy', async () => {
    setAuth()
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /i have verified my email/i }))
    await waitFor(() => {
      expect(screen.getByText(/has not been verified yet/i)).toBeInTheDocument()
    })
  })

  it('resend sends the email and starts the 60s cooldown', async () => {
    setAuth()
    renderPage()
    const resend = screen.getByRole('button', { name: /resend verification email/i })
    fireEvent.click(resend)
    await waitFor(() => expect(mockResend).toHaveBeenCalledTimes(1))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /resend verification email \(\d+s\)/i })).toBeDisabled()
    })
    expect(screen.getByText(/sent!/i)).toBeInTheDocument()
  })

  it('says the link did not go when sign-up could not send it, until a resend works', async () => {
    setAuth()
    mockResend.mockResolvedValue('support')
    renderPage({ state: { verificationSendFailed: true } })
    expect(screen.getByText(/we could not send the link to/i)).toBeInTheDocument()
    expect(screen.queryByText(/we sent a verification link/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /send the link/i }))
    expect(await screen.findByText(/we sent a verification link/i)).toBeInTheDocument()
    expect(screen.queryByText(/we could not send/i)).toBeNull()
  })

  it('maps auth/too-many-requests to friendly copy', async () => {
    setAuth()
    mockResend.mockRejectedValue({ code: 'auth/too-many-requests' })
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /resend verification email/i }))
    await waitFor(() => {
      expect(screen.getByText(/too many attempts/i)).toBeInTheDocument()
    })
  })

  it('"Start again with a different email" signs out and goes to /register', async () => {
    setAuth()
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /start again with a different email/i }))
    expect(mockLogout).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Start again' }))
    await waitFor(() => expect(mockLogout).toHaveBeenCalled())
    // findBy, not getBy: the redirect renders AFTER logout resolves, so a
    // synchronous assertion here is a race that only loses under load — it
    // failed once in a full parallel run and passed on every re-run and in
    // isolation, which is the worst shape a flake can have.
    expect(await screen.findByTestId('register-page')).toBeInTheDocument()
  })

  // The real order: the session is gone, and the page redrawn without it,
  // before logout() returns. That redraw used to send them to sign in.
  it('"Start again" lands on /register even when the page redraws signed out first', async () => {
    setAuth()
    const { rerender } = renderPage()
    let finish
    mockLogout.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    fireEvent.click(screen.getByRole('button', { name: /start again with a different email/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Start again' }))
    await waitFor(() => expect(mockLogout).toHaveBeenCalled())
    setAuth({ currentUser: null, userProfile: null, emailVerified: null })
    rerender(page())
    expect(screen.queryByTestId('login-page')).toBeNull()
    await act(async () => finish())
    expect(screen.getByTestId('register-page')).toBeInTheDocument()
  })

  it('"Sign out" signs out and goes to /login', async () => {
    setAuth()
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /^sign out$/i }))
    // It asks first, and Stay signed in changes nothing.
    fireEvent.click(await screen.findByRole('button', { name: 'Stay signed in' }))
    expect(mockLogout).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /^sign out$/i }))
    const ask = await screen.findByRole('alertdialog')
    fireEvent.click(within(ask).getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(mockLogout).toHaveBeenCalled())
    // findBy, not getBy: the redirect renders AFTER logout resolves, so a
    // synchronous assertion here is a race that only loses under load — it
    // failed once in a full parallel run and passed on every re-run and in
    // isolation, which is the worst shape a flake can have.
    expect(await screen.findByTestId('login-page')).toBeInTheDocument()
  })

  it('auto-polls verification on mount (zero-click cross-tab flow)', async () => {
    setAuth()
    renderPage()
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled())
  })

  // The label used to read "Use a different email", which promises to change
  // the address on THIS account. It signs out and registers a new one, leaving
  // the first abandoned — for an under-18 signup, a minor record with an
  // undeliverable address and no guardian. The screen has to say so.
  it('warns that starting again makes a second account', () => {
    renderPage()
    expect(screen.getByText(/makes a new account/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^use a different email$/i })).toBeNull()
  })
})

describe('VerifyEmail — starting again', () => {
  const startAgain = async () => {
    fireEvent.click(screen.getByRole('button', { name: /start again with a different email/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Start again' }))
    await screen.findByTestId('register-page')
  }

  it('carries the name, the birthday and the grown-up, never the wrong address', async () => {
    sessionStorage.clear(); localStorage.clear()
    setAuth({
      userProfile: {
        id: 'u1', role: 'learner', displayName: 'Chola M', email: 'amina@example.zm',
        dob: '2014-03-14', dobSource: 'year_only', guardian: { channel: 'email', contact: 'mum@example.zm' },
      },
    })
    renderPage()
    await startAgain()
    expect(signupFlow()).toEqual({
      role: 'learner', displayName: 'Chola M', dob: '2014-03-14', dobSource: 'year_only',
      isMinor: true, guardianDraft: 'mum@example.zm',
    })
    // The first birthday answer still stands on this device.
    expect(JSON.parse(localStorage.getItem('zedexams:age-answer')).dob).toBe('2014-03-14')
  })

  it('carries a teacher’s name and role, and asks the 18+ question again', async () => {
    sessionStorage.clear()
    setAuth({ userProfile: { id: 'u1', role: 'teacher', displayName: 'Mrs Banda', ageConfirmed18Plus: true } })
    renderPage()
    await startAgain()
    expect(signupFlow()).toEqual({ role: 'teacher', displayName: 'Mrs Banda' })
  })
})

describe('VerifyEmail — while they wait', () => {
  afterEach(() => { vi.useRealTimers() })

  it('asks by itself every 15 seconds for five minutes, then stops', () => {
    vi.useFakeTimers()
    setAuth()
    renderPage()
    expect(mockRefresh).toHaveBeenCalledTimes(1)
    act(() => { vi.advanceTimersByTime(15_000) })
    expect(mockRefresh).toHaveBeenCalledTimes(2)
    act(() => { vi.advanceTimersByTime(60 * 60_000) })
    expect(mockRefresh).toHaveBeenCalledTimes(21)
  })

  it('offers the past papers', () => {
    setAuth()
    renderPage()
    expect(screen.getByRole('link', { name: /past papers/i })).toHaveAttribute('href', '/papers')
  })
})

describe('VerifyEmail — signed up with a grown-up\'s address', () => {
  const state = { parentsEmail: true }
  const again = () => fireEvent.click(screen.getByRole('button', { name: /send it again/i }))

  it('waits for the grown-up, and asks for no second email', async () => {
    setAuth()
    renderPage({ state })
    expect(screen.getByRole('heading', { name: /ask your grown-up/i })).toBeInTheDocument()
    expect(screen.getByText(/we sent one email to your parent or guardian/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /they said yes/i }))
    expect(await screen.findByText(/they have not said yes yet/i)).toBeInTheDocument()
  })

  it('still knows on another visit, from the profile', () => {
    setAuth({ userProfile: { id: 'u1', role: 'learner', guardian: { sharedAddress: true } } })
    renderPage()
    expect(screen.getByRole('heading', { name: /ask your grown-up/i })).toBeInTheDocument()
  })

  it('sends the same one message again, not the ordinary link', async () => {
    setAuth()
    mockAsk.mockResolvedValue({ ok: true, sent: 'email' })
    renderPage({ state })
    again()
    expect(await screen.findByText(/ask your grown-up to check their email/i)).toBeInTheDocument()
    expect(mockAsk).toHaveBeenCalledWith({ signInAddress: true })
    expect(mockResend).not.toHaveBeenCalled()
  })

  it('falls back to the ordinary link when our message cannot go', async () => {
    setAuth()
    mockAsk.mockRejectedValue({ code: 'functions/unavailable' })
    renderPage({ state })
    again()
    expect(await screen.findByText(/open the link we sent to/i)).toBeInTheDocument()
    expect(mockResend).toHaveBeenCalledTimes(1)
  })

  it('a wait is a wait: it never sends the other email to get round it', async () => {
    setAuth()
    mockAsk.mockRejectedValue({ code: 'functions/resource-exhausted', message: 'Please wait 15 minutes.' })
    renderPage({ state })
    again()
    expect(await screen.findByText('Please wait 15 minutes.')).toBeInTheDocument()
    expect(mockResend).not.toHaveBeenCalled()
  })

  it('after a yes, sends the link only if the address is still not confirmed', async () => {
    setAuth()
    mockAsk.mockResolvedValue({ ok: true, alreadyGranted: true })
    renderPage({ state })
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled())
    mockRefresh.mockResolvedValue(true)
    again()
    await waitFor(() => expect(mockAsk).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: /send it again/i })).toBeEnabled())
    expect(mockResend).not.toHaveBeenCalled()
  })
})
