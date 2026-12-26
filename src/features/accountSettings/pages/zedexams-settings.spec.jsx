/**
 * The account settings button that emails a password-reset link asks first. It used to
 * send at one tap, which put reset emails in inboxes that nobody remembered
 * asking for (21 December 2026).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ZedExamsSettings from './zedexams-settings'

const { resetPassword, updateProfileFields, toast } = vi.hoisted(() => ({
  resetPassword: vi.fn(), updateProfileFields: vi.fn(), toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { uid: 'u1', email: 'learner@example.com', providerData: [], metadata: {} },
    userProfile: { id: 'u1', uid: 'u1' },
    resetPassword,
    updateProfileFields,
    logout: vi.fn(),
  }),
}))
vi.mock('../../../contexts/ThemeContext', () => ({ useTheme: () => ({}), THEMES: [] }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../adminShell', () => ({ AdminThemePicker: () => <div data-testid="admin-theme-picker" /> }))
vi.mock('../../../services/adminMfa', () => ({ getEnrolledFactors: () => [{ enrollmentTime: 'Thu, 03 Dec 2026 08:00:00 GMT' }] }))
vi.mock('../../parentPortal', () => ({ GuardianLinkPanel: () => null }))
vi.mock('../../../services/notifications/fcm', () => ({
  isPushSupported: async () => false,
  pushPermission: async () => 'default',
  requestPushPermission: vi.fn(),
  refreshTokenIfGranted: vi.fn(),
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

describe('My account for an admin', () => {
  const show = (section = '') => render(<MemoryRouter initialEntries={[`/admin/account${section}`]}><ZedExamsSettings role="admin" /></MemoryRouter>)

  it('shows the name, the two-step sign-in, and no way to delete the account', async () => {
    updateProfileFields.mockReset().mockResolvedValue()
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'My account' })).toBeInTheDocument()
    expect(screen.getByText(/On since 3 December 2026/)).toBeInTheDocument()
    expect(screen.getByText('Admin accounts are removed by a super admin.')).toBeInTheDocument()
    expect(screen.queryByText(/Delete my account/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: ' Mutale Banda ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updateProfileFields).toHaveBeenCalledWith({ displayName: 'Mutale Banda' }))
    expect(toast.success).toHaveBeenCalledWith('Your name is saved.')
  })

  it('offers the admin themes, not the reading themes', () => {
    show('?section=appearance')
    expect(screen.getByTestId('admin-theme-picker')).toBeInTheDocument()
  })

  it('is not worded for a child', () => {
    show('?section=security')
    expect(screen.queryByText(/parent or guardian/)).toBeNull()
  })

  it('lists only the alerts an admin gets', () => {
    show('?section=notifications')
    expect(screen.queryByText('Lesson Plans')).toBeNull()
    expect(screen.getByText('Announcements')).toBeInTheDocument()
  })
})
