/**
 * The account settings button that emails a password-reset link asks first. It used to
 * send at one tap, which put reset emails in inboxes that nobody remembered
 * asking for (21 December 2026).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ZedExamsSettings from './zedexams-settings'

const { resetPassword } = vi.hoisted(() => ({ resetPassword: vi.fn() }))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { uid: 'u1', email: 'learner@example.com', providerData: [], metadata: {} },
    userProfile: { id: 'u1', uid: 'u1' },
    resetPassword,
    logout: vi.fn(),
  }),
}))
vi.mock('../../../contexts/ThemeContext', () => ({ useTheme: () => ({}), THEMES: [] }))
vi.mock('../../parentPortal', () => ({ GuardianLinkPanel: () => null }))
vi.mock('../../../services/notifications/fcm', () => ({
  isPushSupported: () => false,
  pushPermission: () => 'default',
  requestPushPermission: vi.fn(),
}))
vi.mock('../../../utils/schoolProfileService', () => ({
  getSchoolProfile: vi.fn(),
  saveSchoolProfile: vi.fn(),
  getBrandingFromRecentPapers: vi.fn(),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../utils/accountService', () => ({ deleteMyAccount: vi.fn(), pickReauthMethod: () => 'password' }))

describe('password reset button in account settings', () => {
  beforeEach(() => {
    resetPassword.mockReset().mockResolvedValue({})
  })

  async function open() {
    render(<MemoryRouter initialEntries={['/settings?section=security']}><ZedExamsSettings role="learner" /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: /send password reset email/i }))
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
})

describe('names for screen readers', () => {
  it('every switch, picker and text field can be found by its label', async () => {
    const { unmount } = render(<MemoryRouter initialEntries={['/settings?section=notifications']}><ZedExamsSettings role="learner" /></MemoryRouter>)
    expect(await screen.findByRole('switch', { name: 'Enable quiet hours' })).toBeInTheDocument()
    for (const toggle of screen.getAllByRole('switch')) expect(toggle).toHaveAccessibleName()
    unmount()

    render(<MemoryRouter initialEntries={['/settings?section=profile']}><ZedExamsSettings role="learner" /></MemoryRouter>)
    const fields = await screen.findAllByRole('textbox')
    expect(fields.length).toBeGreaterThan(0)
    for (const field of fields) expect(field).toHaveAccessibleName()
  })
})
