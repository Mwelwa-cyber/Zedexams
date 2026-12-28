import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import TeacherLayout from './TeacherLayout'
import { setActiveShellNavGuard, __resetShellNavGuard } from '../../../shared/utils/shellNavGuardCore'
import { requestTeacherLogout } from '../../../shared/utils/teacherShellActions'

// Every teacher navigation surface now asks studioAvailability which studios
// are on offer, and that reads settings/global. Stubbed to the LAUNCH state
// (no flags set → Worksheet Studio withdrawn, Rubric Studio retired).
vi.mock('../../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: { featureFlags: {} }, loaded: true, live: true }),
}))

function LocationSink() {
  const { pathname } = useLocation()
  return <div data-testid="loc">{pathname}</div>
}

// The shell's page-level chrome is exercised elsewhere; stub it so the spec
// focuses on the navigation.
// Sign-in recording touches Firebase and is not under test here.
vi.mock('../hooks/useLoginSessionRecorder', () => ({ default: () => {} }))
vi.mock('../components/TeacherTopBar', () => ({ default: () => <div data-testid="topbar" /> }))
vi.mock('../components/TeacherNotifications', () => ({ default: () => null }))
vi.mock('../components/TeacherSearch', () => ({
  default: ({ onClose }) => <button type="button" onClick={onClose}>The search</button>,
}))
// Exactly one navigation system is MOUNTED at a time (not CSS-hidden), so a
// spec has to say which viewport it is testing. jsdom reports no viewport, so
// drive the hook directly. The swap itself is covered end-to-end, across real
// breakpoints, in dashboardV2/responsiveNavigation.spec.jsx.
let mobile = false
vi.mock('../../../shared/hooks/useIsMobile', () => ({ default: () => mobile }))
// MobileHeader's bell reads the app-wide NotificationProvider (main.jsx).
vi.mock('../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ unreadCount: 0, open: false, setOpen: () => {} }),
}))

const logout = vi.fn().mockResolvedValue()
const auth = {
  logout,
  currentUser: { displayName: 'Bwalya Chanda', email: 'bwalya@example.com' },
  userProfile: { displayName: 'Bwalya Chanda', email: 'bwalya@example.com' },
  isAdmin: false,
}
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => auth,
}))

function renderLayout(path = '/teacher/library') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="*"
          element={
            <TeacherLayout>
              <div>Page content</div>
            </TeacherLayout>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('TeacherLayout (V2 shell sidebar)', () => {
  beforeEach(() => {
    logout.mockClear()
    auth.isAdmin = false
    mobile = false
  })

  it('renders the shared V2 sidebar with the full teacher map, not the old Teacher Panel', () => {
    renderLayout()
    const sidebar = screen.getByLabelText('Teacher navigation')
    expect(screen.queryByText('Teacher Panel')).not.toBeInTheDocument()
    // Full-coverage destinations the dashboard's curated nav does not list
    for (const label of ['Weekly Forecast', 'Record of Work', 'Class Register', 'School Calendar', 'Syllabi Studio', 'Curriculum']) {
      expect(within(sidebar).getByText(label)).toBeInTheDocument()
    }
    // V2 settings group + page content still render
    expect(within(sidebar).getByText('Help & Support')).toBeInTheDocument()
    expect(screen.getByText('Page content')).toBeInTheDocument()
    // No Admin Panel entry for regular teachers
    expect(within(sidebar).queryByText('Admin Panel')).not.toBeInTheDocument()
  })

  it('marks the current section active', () => {
    renderLayout('/teacher/library')
    const active = screen.getByRole('link', { name: /My Library/ })
    expect(active).toHaveAttribute('aria-current', 'page')
  })

  it('logging out asks for confirmation first', async () => {
    const user = userEvent.setup()
    renderLayout()
    await user.click(screen.getByRole('button', { name: /Bwalya Chanda/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(logout).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog', { name: 'Log out of ZedExams?' })).toBeInTheDocument()
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /Log out/ }))
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('a failed log out says so and stays on the page (it used to do nothing)', async () => {
    const user = userEvent.setup()
    logout.mockRejectedValueOnce(new Error('network'))
    renderLayout()
    await user.click(screen.getByRole('button', { name: /Bwalya Chanda/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /Log out/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/still signed in/)
    expect(screen.getByText('Page content')).toBeInTheDocument()
  })

  it('admins get the Admin Panel shortcut at the top', () => {
    auth.isAdmin = true
    renderLayout()
    const sidebar = screen.getByLabelText('Teacher navigation')
    expect(within(sidebar).getByText('Admin Panel')).toBeInTheDocument()
  })

  it('Ctrl+K opens the search on any teacher page, but not over another dialog', async () => {
    const user = userEvent.setup()
    renderLayout()
    const dialog = document.createElement('div')
    dialog.setAttribute('aria-modal', 'true')
    document.body.append(dialog)
    await user.keyboard('{Control>}k{/Control}')
    expect(screen.queryByText('The search')).toBeNull()
    dialog.remove()
    await user.keyboard('{Control>}k{/Control}')
    await user.click(await screen.findByText('The search'))
    expect(screen.queryByText('The search')).toBeNull()
  })

  describe('on a phone', () => {
    beforeEach(() => { mobile = true })

    it('the header names the page and opens the search', async () => {
      const user = userEvent.setup()
      renderLayout('/teacher/library/abc')
      const header = document.querySelector('.tdv2m-header')
      expect(within(header).getByText('My Library')).toBeInTheDocument()
      await user.click(within(header).getByRole('button', { name: 'Search' }))
      expect(await screen.findByText('The search')).toBeInTheDocument()
    })

    it('has one help button: a report inside a tool, Help & Support elsewhere', () => {
      const { unmount } = renderLayout('/teacher/library')
      let header = document.querySelector('.tdv2m-header')
      expect(within(header).getByRole('button', { name: /^Report a problem/ })).toBeInTheDocument()
      expect(within(header).queryByRole('link', { name: 'Help and support' })).toBeNull()
      unmount()
      renderLayout('/teacher/subscription')
      header = document.querySelector('.tdv2m-header')
      expect(within(header).queryByRole('button', { name: /^Report a problem/ })).toBeNull()
      expect(within(header).getByRole('link', { name: 'Help and support' })).toHaveAttribute('href', '/teacher/help')
    })

    it('tells fixed things how much room the bottom bar takes, and clears it after', () => {
      const root = document.documentElement
      const { unmount } = renderLayout()
      expect(root.style.getPropertyValue('--teacher-dock-h')).toBe('74px')
      expect(root.dataset.teacherMobileHeader).toBe('shown')
      unmount()
      expect(root.style.getPropertyValue('--teacher-dock-h')).toBe('')
      expect(root.dataset.teacherMobileHeader).toBeUndefined()
    })
  })

  it('keeps the bottom bar’s height when a wide screen is turned narrow', () => {
    const page = (n) => (
      <MemoryRouter initialEntries={['/teacher/library']}><TeacherLayout><div>Page {n}</div></TeacherLayout></MemoryRouter>
    )
    const root = document.documentElement
    const { rerender, unmount } = render(page(1))
    expect(root.style.getPropertyValue('--teacher-dock-h')).toBe('0px')
    mobile = true
    rerender(page(2))
    expect(root.style.getPropertyValue('--teacher-dock-h')).toBe('74px')
    unmount()
    expect(root.style.getPropertyValue('--teacher-dock-h')).toBe('')
  })

  describe('shell-nav unsaved guard', () => {
    afterEach(() => __resetShellNavGuard())

    function renderWithSink(path = '/teacher/attendance') {
      return render(
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="*" element={<TeacherLayout><LocationSink /></TeacherLayout>} />
          </Routes>
        </MemoryRouter>,
      )
    }

    it('a registered dirty gate that DENIES blocks a shell sidebar navigation', async () => {
      const user = userEvent.setup()
      const gate = vi.fn(() => false) // teacher declines "leave without saving?"
      setActiveShellNavGuard(gate)
      renderWithSink('/teacher/attendance')
      expect(screen.getByTestId('loc')).toHaveTextContent('/teacher/attendance')

      await user.click(screen.getByRole('link', { name: /My Library/ }))
      // The capture listener consulted the gate and cancelled the SPA navigation.
      expect(gate).toHaveBeenCalled()
      expect(screen.getByTestId('loc')).toHaveTextContent('/teacher/attendance')
    })

    it('no registered gate → shell navigation proceeds as normal', async () => {
      const user = userEvent.setup()
      renderWithSink('/teacher/attendance')
      await user.click(screen.getByRole('link', { name: /My Library/ }))
      expect(screen.getByTestId('loc')).toHaveTextContent('/teacher/library')
    })

    it('a gate that ALLOWS lets the shell navigation through', async () => {
      const user = userEvent.setup()
      setActiveShellNavGuard(() => true) // teacher accepts the discard
      renderWithSink('/teacher/attendance')
      await user.click(screen.getByRole('link', { name: /My Library/ }))
      expect(screen.getByTestId('loc')).toHaveTextContent('/teacher/library')
    })

    it('gates shared chrome INSIDE <main> (TeacherTopBar-style) but exempts register-owned content', async () => {
      const user = userEvent.setup()
      setActiveShellNavGuard(() => false)
      render(
        <MemoryRouter initialEntries={['/teacher/register/c1']}>
          <Routes>
            <Route path="*" element={
              <TeacherLayout>
                {/* Shared chrome rendered inside <main> — NOT register-owned.
                    The old closest('main') exemption let this slip through. */}
                <Link to="/teacher/library" data-testid="shared">Shared</Link>
                {/* The register's own content marks itself; its links already
                    call guardLink, so the capture listener must NOT re-gate it. */}
                <div data-register-self-guarded>
                  <Link to="/teacher/register/c1/attendance" data-testid="owned">Owned</Link>
                </div>
                <LocationSink />
              </TeacherLayout>
            } />
          </Routes>
        </MemoryRouter>,
      )
      // Shared in-<main> link is gated → navigation cancelled.
      await user.click(screen.getByTestId('shared'))
      expect(screen.getByTestId('loc')).toHaveTextContent('/teacher/register/c1')
      // Register-owned link is exempt from the capture listener → proceeds.
      await user.click(screen.getByTestId('owned'))
      expect(screen.getByTestId('loc')).toHaveTextContent('/teacher/register/c1/attendance')
    })
  })

  it('renders the V2 mobile chrome: header and bottom nav, and no side menu', () => {
    mobile = true
    renderLayout()
    const bottom = screen.getByRole('navigation', { name: 'Quick navigation' })
    expect(within(bottom).getByText('Home')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open menu' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Teacher navigation')).not.toBeInTheDocument()
    expect(document.querySelector('.tdv2m-drawer-root')).toBeNull()
    // The picture in the corner opens My profile, as a learner's does.
    const me = screen.getByRole('link', { name: 'My profile' })
    expect(me).toHaveAttribute('href', '/teacher/account')
    expect(me).toHaveTextContent('BC')
  })

  // Held sideways the phone shows no dock, so this is the way back to the tools.
  // dashboardV2.css hides it upright, where the dock has Home.
  it('the logo in the phone header goes Home from every other page', async () => {
    const user = userEvent.setup()
    mobile = true
    render(
      <MemoryRouter initialEntries={['/settings/profile']}>
        <Routes>
          <Route path="*" element={<TeacherLayout><LocationSink /></TeacherLayout>} />
        </Routes>
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('link', { name: 'Go to Home' }))
    expect(screen.getByTestId('loc')).toHaveTextContent('/teacher')
    expect(screen.queryByRole('link', { name: 'Go to Home' })).not.toBeInTheDocument()
  })

  it('Log out from the phone waits for the unsaved-work question', () => {
    mobile = true
    renderLayout('/teacher')
    setActiveShellNavGuard(() => false)
    act(() => requestTeacherLogout())
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    __resetShellNavGuard()
    act(() => requestTeacherLogout())
    expect(screen.getByRole('alertdialog', { name: 'Log out of ZedExams?' })).toBeInTheDocument()
  })
})
