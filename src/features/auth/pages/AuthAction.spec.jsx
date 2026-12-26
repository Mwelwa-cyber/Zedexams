/** /auth/action: the links in our emails, first use and used again. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

const h = vi.hoisted(() => ({
  auth: { currentUser: null, authStateReady: () => Promise.resolve() },
  apply: vi.fn(), check: vi.fn(), confirm: vi.fn(), verifyReset: vi.fn(),
}))
vi.mock('../../../firebase/config', () => ({ auth: h.auth, db: {} }))
vi.mock('firebase/auth', () => ({
  applyActionCode: (...a) => h.apply(...a), checkActionCode: (...a) => h.check(...a),
  confirmPasswordReset: (...a) => h.confirm(...a), verifyPasswordResetCode: (...a) => h.verifyReset(...a),
}))
vi.mock('firebase/firestore', () => ({ doc: () => ({}), serverTimestamp: () => 'ts', updateDoc: () => Promise.resolve() }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import AuthAction from './AuthAction'

function Where() {
  const l = useLocation()
  return <p data-testid="at">{l.pathname}{l.search} {l.state?.email || '-'}</p>
}
const open = (mode) => render(
  <MemoryRouter initialEntries={[`/auth/action?mode=${mode}&oobCode=c`]}>
    <Routes>
      <Route path="/auth/action" element={<AuthAction />} />
      <Route path="*" element={<Where />} />
    </Routes>
  </MemoryRouter>,
)
const used = Object.assign(new Error('x'), { code: 'auth/invalid-action-code' })
const person = (emailVerified) => ({ uid: 'u', email: 'a@b.zm', emailVerified, reload: () => Promise.resolve(), getIdToken: () => Promise.resolve('t') })

beforeEach(() => { vi.clearAllMocks(); h.auth.currentUser = null })

describe('AuthAction', () => {
  it('a used verify link is fine for somebody already verified', async () => {
    h.check.mockRejectedValue(used)
    h.auth.currentUser = person(true)
    open('verifyEmail')
    expect(await screen.findByRole('heading', { name: 'Email verified' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByTestId('at')).toHaveTextContent(/^\/ -$/)
  })

  it('signed out, it says they may be verified already and opens sign in', async () => {
    h.check.mockRejectedValue(used)
    open('verifyEmail')
    expect(await screen.findByRole('alert')).toHaveTextContent('You may already be verified. Try signing in.')
    fireEvent.click(screen.getByRole('button', { name: 'Go to sign in' }))
    expect(screen.getByTestId('at')).toHaveTextContent('/login')
  })

  it('signed in and not verified, it leads to a new link', async () => {
    h.check.mockRejectedValue(used)
    h.auth.currentUser = person(false)
    open('verifyEmail')
    fireEvent.click(await screen.findByRole('button', { name: 'Get a new link' }))
    expect(screen.getByTestId('at')).toHaveTextContent('/verify-email')
  })

  it('a used password link leads to a new one', async () => {
    h.verifyReset.mockRejectedValue(used)
    open('resetPassword')
    fireEvent.click(await screen.findByRole('button', { name: 'Send me a new link' }))
    expect(screen.getByTestId('at')).toHaveTextContent('/login?reset=1')
  })

  it('asks for the new password once, can show it, and hands the email to sign in', async () => {
    h.verifyReset.mockResolvedValue('a@b.zm')
    h.confirm.mockResolvedValue(undefined)
    open('resetPassword')
    const box = await screen.findByLabelText('New password')
    fireEvent.change(box, { target: { value: 'newpass1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(box).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }))
    await waitFor(() => expect(h.confirm).toHaveBeenCalledWith(h.auth, 'c', 'newpass1'))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to sign in' }))
    expect(screen.getByTestId('at')).toHaveTextContent('/login a@b.zm')
  })

  describe('leads people who use the Android app back to it', () => {
    const agent = (ua) => vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ua)
    afterEach(() => vi.restoreAllMocks())

    it('after confirming an email', async () => {
      agent('Mozilla/5.0 (Linux; Android 10; K) Chrome/120 Mobile')
      h.apply.mockResolvedValue()
      h.check.mockResolvedValue({ data: { email: 'a@b.zm' } })
      open('verifyEmail')
      expect(await screen.findByText(/^Do you use the ZedExams app\? Go back to it\./)).toBeInTheDocument()
    })

    it('not on another phone or a computer', async () => {
      agent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')
      h.apply.mockResolvedValue()
      h.check.mockResolvedValue({ data: { email: 'a@b.zm' } })
      open('verifyEmail')
      await screen.findByRole('heading', { name: 'Email verified' })
      expect(screen.queryByText(/ZedExams app/)).toBeNull()
    })
  })
})
