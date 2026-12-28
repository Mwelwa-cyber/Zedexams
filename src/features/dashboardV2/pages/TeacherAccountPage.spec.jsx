import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { TeacherLayout } from '../../teacherShell'
import TeacherAccountPage from './TeacherAccountPage'

const auth = {
  isTeacher: true,
  isAdmin: false,
  currentUser: { displayName: 'Bwalya Chanda', email: 'bwalya@example.com' },
  userProfile: { displayName: 'Bwalya Chanda', email: 'bwalya@example.com', school: 'Sample School' },
  logout: vi.fn().mockResolvedValue(),
}
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../../../shared/hooks/useIsMobile', () => ({ default: () => true }))
vi.mock('../../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: { featureFlags: {} }, loaded: true, live: true }),
}))
vi.mock('../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ unreadCount: 0, open: false, setOpen: () => {} }),
}))
vi.mock('../../teacherShell/components/TeacherTopBar', () => ({ default: () => null }))
vi.mock('../../teacherShell/components/TeacherNotifications', () => ({ default: () => null }))
vi.mock('../../teacherShell/hooks/useLoginSessionRecorder', () => ({ default: () => {} }))

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/teacher/account']}>
        <TeacherLayout variant="dashboard"><TeacherAccountPage /></TeacherLayout>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

describe('My profile on a teacher’s phone', () => {
  beforeEach(() => { auth.isAdmin = false; auth.logout.mockClear() })

  it('says who is signed in and opens what the sidebar had', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Bwalya Chanda' })).toBeInTheDocument()
    expect(screen.getByText('Sample School · Free plan')).toBeInTheDocument()
    for (const [name, href] of [
      ['Profile', '/settings/profile'],
      ['Subscription', '/teacher/subscription'],
      ['Settings', '/settings'],
      ['Help & Support', '/teacher/help'],
    ]) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href)
    }
    expect(screen.queryByRole('link', { name: 'Admin Panel' })).toBeNull()
  })

  it('gives an admin the way back to the admin side', () => {
    auth.isAdmin = true
    renderPage()
    expect(screen.getByRole('link', { name: 'Admin Panel' })).toHaveAttribute('href', '/admin')
  })

  it('dark colours switch the page, and light colours switch it back', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Dark colours' }))
    expect(document.querySelector('.tdv2-page')).toHaveClass('is-dark')
    await user.click(screen.getByRole('button', { name: 'Light colours' }))
    expect(document.querySelector('.tdv2-page')).not.toHaveClass('is-dark')
  })

  it('Log out asks first', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(screen.getByRole('alertdialog', { name: 'Log out of ZedExams?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(auth.logout).not.toHaveBeenCalled()
  })
})
