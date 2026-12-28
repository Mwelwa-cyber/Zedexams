import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { TeacherLayout } from '../../teacherShell'
import HelpSupportPage from './HelpSupportPage'

// Force the mobile chrome regardless of jsdom viewport.
vi.mock('../../../shared/hooks/useIsMobile', () => ({ default: () => true }))
vi.mock('../../marketing', () => ({
  ContactDialog: ({ open, source }) => (open ? <div role="dialog" aria-label={`contact:${source}`} /> : null),
}))
vi.mock('../../feedback', () => ({
  FeedbackDialog: ({ open, source }) => (open ? <div role="dialog" aria-label={`feedback:${source}`} /> : null),
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { displayName: 'Bwalya Chanda', email: 'bwalya@example.com' },
    userProfile: { displayName: 'Bwalya Chanda', email: 'bwalya@example.com' },
    logout: vi.fn().mockResolvedValue(),
  }),
}))
vi.mock('../../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: { supportEmail: 'support@zedexams.com' } }),
}))
vi.mock('../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ unreadCount: 0, open: false, setOpen: () => {} }),
}))
// Not part of the chrome under test, and it boots Firebase.
vi.mock('../../teacherShell/components/TeacherTopBar', () => ({ default: () => <div data-testid="topbar" /> }))
vi.mock('../../teacherShell/components/TeacherNotifications', () => ({ default: () => null }))
vi.mock('../../teacherShell/hooks/useLoginSessionRecorder', () => ({ default: () => {} }))

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/teacher/help']}>
        <TeacherLayout variant="dashboard">
          <HelpSupportPage />
        </TeacherLayout>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

describe('HelpSupportPage (mobile chrome)', () => {
  it('renders mobile header + bottom nav instead of the desktop sidebar', () => {
    renderPage()
    expect(screen.queryByLabelText('Teacher navigation')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open menu' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/teacher')
    const bottom = screen.getByRole('navigation', { name: 'Quick navigation' })
    expect(within(bottom).getByText('Home')).toBeInTheDocument()
    // Help content still fully present
    expect(screen.getByRole('heading', { name: /Help & Support/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Send us a message/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Chat with us on WhatsApp/ })).toBeInTheDocument()
  })

  it('contact channels still open their dialogs on mobile', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /Report a problem/ }))
    expect(screen.getByRole('dialog', { name: 'contact:teacher-help-report' })).toBeInTheDocument()
  })
})
