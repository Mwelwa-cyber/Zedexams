/**
 * The teacher settings button that emails a password-reset link asks first. It used to
 * send at one tap, which put reset emails in inboxes that nobody remembered
 * asking for (21 December 2026).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import SecurityPanel from './SecurityPanel'

const { resetPassword } = vi.hoisted(() => ({ resetPassword: vi.fn() }))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { uid: 'u1', email: 'learner@example.com', providerData: [], metadata: {} },
    userProfile: { id: 'u1', uid: 'u1' },
    resetPassword,
    logout: vi.fn(),
  }),
}))
vi.mock('../components/LoginActivitySections', () => ({ default: () => null }))
vi.mock('../../../utils/accountService', () => ({ deleteMyAccount: vi.fn(), pickReauthMethod: () => 'password' }))

describe('password reset button in teacher settings', () => {
  beforeEach(() => {
    resetPassword.mockReset().mockResolvedValue({})
  })

  async function open() {
    render(<MemoryRouter initialEntries={['/settings?section=security']}><SecurityPanel /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: /email me a password reset link/i }))
    return screen.findByRole('alertdialog')
  }

  it('one tap sends nothing, and says where the email would go', async () => {
    const dialog = await open()
    expect(dialog).toHaveTextContent('learner@example.com')
    expect(resetPassword).not.toHaveBeenCalled()
  })

  it('Cancel sends nothing', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(resetPassword).not.toHaveBeenCalled()
  })

  it('Send email sends once and closes', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Send email' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(resetPassword).toHaveBeenCalledTimes(1)
    expect(resetPassword).toHaveBeenCalledWith('learner@example.com')
  })

  it('says so when the email could not be sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    resetPassword.mockRejectedValue(new Error('offline'))
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Send email' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not send the email')
    expect(screen.queryByRole('button', { name: /reset email sent/i })).toBeNull()
  })
})

describe('deleting a teacher account', () => {
  it('says class lists, marks and attendance go too, and where to save a copy first', () => {
    render(<MemoryRouter><SecurityPanel /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }))
    expect(screen.getByText(/all your class lists, with every learner’s marks and attendance/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'My Library' })).toHaveAttribute('href', '/teacher/library')
    expect(screen.getByRole('link', { name: 'Class List' })).toHaveAttribute('href', '/teacher/register')
  })
})
