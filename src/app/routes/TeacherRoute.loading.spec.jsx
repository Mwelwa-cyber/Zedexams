/**
 * What a teacher sees, and what starts downloading, before a teacher page can
 * render: the session is still being restored, or the shell's own code is
 * still on its way. teacherRoutes.spec.jsx answers "is every page inside the
 * shell"; this answers "is the wait ever a blank page, and does it waste time".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// The guard is stubbed per test: either still restoring (renders its own
// loader, never the children) or done (renders the children).
const guard = vi.hoisted(() => ({ restoring: true }))
vi.mock('../guards/ProtectedRoute', () => ({
  default: ({ children }) => (guard.restoring ? <div data-testid="restoring" /> : children),
}))

// The real shell is a heavy graph and not the subject here; a stand-in whose
// download the test controls is.
const shell = vi.hoisted(() => {
  const state = { imported: 0, release: null }
  state.promise = new Promise((resolve) => { state.release = resolve })
  return state
})
vi.mock('../../features/teacherShell/pages/TeacherLayout', async () => {
  shell.imported += 1
  await shell.promise
  return { default: ({ children }) => <div data-teacher-shell="">{children}</div> }
})

vi.mock('../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ loaded: true, settings: { featureFlags: {} } }),
}))
// StudioGate (statically imported by the route table) pulls live usage data,
// which boots Firebase; not under test here.
vi.mock('../../features/subscription', () => ({ UsageReminderBanner: () => null, StudioAllowanceLine: () => null }))
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ isAdmin: false, userProfile: { role: 'teacher', teacherPlan: 'pro' } }),
}))

const { TeacherRoute } = await import('./teacherRoutes')
const { AUTH_HINT_KEY } = await import('../../firebase/authSessionHint')
const { TEACHER_SHELL_SLOW_MS } = await import('./TeacherShellFallback')

function renderRoute(props = {}) {
  return render(
    <MemoryRouter>
      <TeacherRoute {...props}><p>studio body</p></TeacherRoute>
    </MemoryRouter>,
  )
}

describe('TeacherRoute while the page cannot render yet', () => {
  beforeEach(() => {
    localStorage.clear()
    guard.restoring = true
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts the shell and page downloads during session restore on a device that holds a session', async () => {
    localStorage.setItem(AUTH_HINT_KEY, '1')
    const preload = vi.fn()
    renderRoute({ preload })
    expect(screen.getByTestId('restoring')).toBeInTheDocument()
    expect(preload).toHaveBeenCalledTimes(1)
    // The shell's chunk is requested now, not after the session resolves.
    await vi.waitFor(() => expect(shell.imported).toBe(1))
  })

  it('downloads nothing extra for a visitor with no session on this device', () => {
    const preload = vi.fn()
    renderRoute({ preload })
    expect(preload).not.toHaveBeenCalled()
  })

  it('shows the outline of the shell, not a blank page, while the shell code downloads', async () => {
    vi.useFakeTimers()
    guard.restoring = false
    renderRoute()
    // Quick loads paint nothing extra (shared ~200 ms delay)…
    expect(screen.queryByTestId('teacher-shell-loading')).toBeNull()
    await act(async () => { vi.advanceTimersByTime(400) })
    const placeholder = screen.getByTestId('teacher-shell-loading')
    expect(placeholder).toBeInTheDocument()
    // …the placeholder can never pass for the real shell…
    expect(document.querySelector('[data-teacher-shell]')).toBeNull()
    // …and a long wait says so in words.
    expect(screen.queryByText('Loading your workspace…')).toBeNull()
    await act(async () => { vi.advanceTimersByTime(TEACHER_SHELL_SLOW_MS) })
    expect(screen.getByRole('status')).toHaveTextContent('Loading your workspace…')

    vi.useRealTimers()
    await act(async () => { shell.release() })
    expect(await screen.findByText('studio body')).toBeInTheDocument()
    expect(screen.queryByTestId('teacher-shell-loading')).toBeNull()
  })
})
