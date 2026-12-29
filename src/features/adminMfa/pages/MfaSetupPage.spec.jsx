import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ begin: vi.fn(), enrolled: false, unknown: false }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'a1' }, isAdmin: true, mfaEnrolled: h.enrolled, mfaUnknown: h.unknown, logout: vi.fn() }),
}))
vi.mock('../../auth', () => ({ OtpInput: () => null, GoogleSignInButton: () => null }))
vi.mock('../../../shared/components/Logo', () => ({ default: () => null }))
vi.mock('qrcode', () => ({ default: { toDataURL: async () => 'data:image/png;base64,x' } }))
vi.mock('../../../services/adminMfa', () => ({
  beginTotpEnrollment: h.begin,
  completeTotpEnrollment: vi.fn(),
  reauthenticateWithGoogle: vi.fn(),
  reauthenticateWithPassword: vi.fn(),
  primaryProviderId: () => 'password',
  recordMfaEnrollmentEvent: vi.fn(),
}))
import MfaSetupPage from './MfaSetupPage'

const show = () => render(<MemoryRouter><MfaSetupPage /></MemoryRouter>)
beforeEach(() => { h.enrolled = false; h.unknown = false; h.begin.mockReset() })

it('names the app to install, and gives a phone a link that opens it', async () => {
  h.begin.mockResolvedValue({ secret: {}, qrCodeUrl: 'otpauth://totp/ZedExams?secret=ABC', secretKey: 'ABC' })
  show()
  expect(screen.getByText('Google Authenticator')).toBeInTheDocument()
  expect(screen.queryByText(/multi-factor/i)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'I have the app, start' }))
  expect(await screen.findByText('On this phone: open my authenticator app')).toHaveAttribute('href', 'otpauth://totp/ZedExams?secret=ABC')
  expect(screen.getByText('ABC')).toBeInTheDocument()
})

it('does not ask an admin who has finished to sign in again', () => {
  h.enrolled = true
  show()
  expect(screen.getByRole('button', { name: 'Go to dashboard' })).toBeInTheDocument()
  expect(screen.queryByText(/sign in again/i)).toBeNull()
})

it('does not offer the setup before the server has said whether it is on', () => {
  h.unknown = true
  const { rerender } = show()
  expect(screen.getByText('Checking your sign-in…')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'I have the app, start' })).toBeNull()
  h.unknown = false
  h.enrolled = true
  rerender(<MemoryRouter><MfaSetupPage /></MemoryRouter>)
  expect(screen.getByRole('button', { name: 'Go to dashboard' })).toBeInTheDocument()
})
