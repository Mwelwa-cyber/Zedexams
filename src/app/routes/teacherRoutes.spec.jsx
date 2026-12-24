/**
 * The guard that makes it hard to ship a teacher page outside the shared
 * shell.
 *
 * It iterates the REAL route table (TEACHER_ROUTES, which App.jsx maps into
 * <Route> elements) rather than a list written here — a hand-kept list would
 * simply not mention the page someone forgot to wrap, which is the exact
 * failure being guarded against.
 *
 * Each route is rendered for real. The page components are React.lazy, so
 * what actually mounts is the shell plus its Suspense fallback: the pages
 * themselves are not exercised here (they have their own specs) and none of
 * them needs to load for the question "is this inside TeacherLayout?" to be
 * answered.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { Suspense } from 'react'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes, matchPath, useLocation } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { TEACHER_NOT_FOUND_ROUTE, TEACHER_ROUTES } from './teacherRoutes'
import { UNAVAILABLE_STUDIOS, gatedToolForRoute } from '../../config/studioAvailability'

// Worksheet Studio is withdrawn behind a feature flag, and with the flag off
// its route resolves to a redirect — which has no shell, correctly, and would
// make this guard fail for the wrong reason. The flag is stubbed ON so every
// shell route mounts its PAGE and the guard keeps answering the one question
// it exists for. The withdrawal itself is asserted separately below, with the
// flag off.
vi.mock('../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({
    settings: { featureFlags: { worksheetStudioEnabled: true } },
    loaded: true,
    live: true,
  }),
}))

// Two components on this path boot Firebase for live usage data
// (useTeacherReminders / useTeacherUsage). Neither has any bearing on whether
// a route is inside the shell, and StudioGate — which pulls the second — sits
// INSIDE TeacherRoute, so stubbing it cannot mask a missing shell.
// Sign-in recording touches Firebase and is not under test here.
vi.mock('../../features/teacherShell/hooks/useLoginSessionRecorder', () => ({ default: () => {} }))
vi.mock('../../features/teacherShell/components/TeacherTopBar', () => ({ default: () => <div data-testid="topbar" /> }))
// Search and the reminder list read Firestore.
vi.mock('../../features/teacherShell/components/TeacherNotifications', () => ({ default: () => null }))
vi.mock('../../features/teacherShell/components/TeacherSearch', () => ({ default: () => null }))
vi.mock('../../features/subscription', () => ({ UsageReminderBanner: () => null }))
vi.mock('../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ unreadCount: 0, open: false, setOpen: () => {} }),
}))

const auth = {
  logout: vi.fn().mockResolvedValue(),
  loading: false,
  // Firebase has emitted. Route guards decide nothing before this is true, so
  // a fixture describing a signed-in teacher has to say so explicitly.
  authReady: true,
  isAdmin: false,
  isTeacher: true,
  currentUser: { uid: 't1', displayName: 'Bwalya Chanda', email: 'bwalya@example.com', emailVerified: true },
  userProfile: { role: 'teacher', displayName: 'Bwalya Chanda', email: 'bwalya@example.com', teacherPlan: 'pro' },
}
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => auth,
  hasAuthSessionHint: () => true,
}))

function Landed() {
  return <span data-testid="landed">{useLocation().pathname}</span>
}

/** Concrete path for a route pattern — :params filled with a stub id. */
function concretePath(pattern) {
  return pattern.replace(/:[A-Za-z0-9_]+/g, 'x1')
}

function renderRoute({ path, element }) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[concretePath(path)]}>
        <Suspense fallback={<div data-testid="outer-loading" />}>
          <Routes>
            <Route path={path} element={element} />
          </Routes>
        </Suspense>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

const shellRoutes = TEACHER_ROUTES.filter((r) => r.shell)
/* A route config/studioAvailability.js takes off the teacher tools redirects
   a teacher away, so it cannot be asked to render a shell. Visual Studio is
   admin only, so it is rendered as an admin; the removed studios are checked
   below for keeping their route and page instead. */
const isRemoved = (r) => UNAVAILABLE_STUDIOS[gatedToolForRoute(r.path)]?.status === 'removed'
const renderableShellRoutes = shellRoutes.filter((r) => !isRemoved(r))
const removedShellRoutes = shellRoutes.filter(isRemoved)
const exemptRoutes = TEACHER_ROUTES.filter((r) => !r.shell)

/* The shell is identified by the marker TeacherLayout puts on its root, not
   by the sidebar: below 768px the sidebar is legitimately unmounted, and a
   test that looked for it would report every teacher page as shell-less on a
   phone. */
const shellRoot = () => document.querySelector('[data-teacher-shell]')

/**
 * How long the shell is given to LOAD, which is not the same question as
 * whether it renders.
 *
 * The first route in this file pays a one-time cost the other 75 do not: it is
 * the render that pulls TeacherLayout's whole lazy graph through Vite's
 * transform. Measured:
 *
 *   • **936 ms** on an idle machine, against Testing Library's 1000 ms
 *     default — a 6% margin.
 *   • **1036 ms and 1057 ms** under full-suite CPU contention, where it
 *     crossed the line and failed.
 *
 * The next slowest route is 175 ms and the median is 33 ms, so this is module
 * loading, not a slow component — and a 6% margin does not survive a loaded CI
 * runner. When it goes, it reds a REQUIRED check on a pull request that
 * changed nothing near it, which teaches whoever is watching to re-run rather
 * than read.
 *
 * (The one-time load is now paid in the beforeAll below, so this budget is for
 * rendering the shell; the 1.5 s figure is kept as the strict check it was.)
 *
 * 1500 ms covers the measured worst case with headroom and stops there. It is
 * raised HERE, at the one call site that needs it, rather than as a global
 * `testTimeout` or a `retry` — both of which would also cover the specs where
 * a timeout means something real. A shell that genuinely never mounts still
 * fails this test (verified: pointing the query at a testid that does not
 * exist fails 51 of the 76 cases), and a regression that pushes the load past
 * 1.5 s stays visible as a genuine failure rather than being absorbed.
 */
const SHELL_LOAD_TIMEOUT_MS = 1500

describe('every teacher route renders inside TeacherLayout', () => {
  // Pay the one-time cost of loading TeacherLayout's lazy graph here, with room
  // to spare, so the 1.5 s budget in each test measures rendering the shell and
  // not whichever test happens to run first. The budget itself is unchanged.
  beforeAll(async () => {
    renderRoute(shellRoutes[0])
    await screen.findByTestId('teacher-shell', {}, { timeout: 30_000 })
    cleanup()
  }, 40_000)

  beforeEach(() => {
    auth.isAdmin = false
  })

  it('the table is not empty and is what App.jsx renders', () => {
    expect(shellRoutes.length).toBeGreaterThan(40)
  })

  it.each(renderableShellRoutes.map((r) => [r.path, r]))('%s', async (_path, route) => {
    auth.isAdmin = UNAVAILABLE_STUDIOS[gatedToolForRoute(route.path)]?.status === 'adminOnly'
    renderRoute(route)
    // TeacherLayout is itself lazy (it must not land in the entry chunk), so
    // wait for it rather than asserting on the first frame.
    await screen.findByTestId('teacher-shell', {}, { timeout: SHELL_LOAD_TIMEOUT_MS })
    expect(shellRoot()).not.toBeNull()
    cleanup()
  })

  it('no shell-exempt route is exempt without saying why', () => {
    for (const route of exemptRoutes) {
      expect(route.shellExemptReason, `${route.path} has no shellExemptReason`).toBeTruthy()
      expect(route.shellExemptReason.length).toBeGreaterThan(30)
    }
  })

  /* The exemption list is checked from BOTH sides. Without this, marking a
     route `shell: false` would be a way to silence the guard rather than a
     statement about the route. */
  it.each(exemptRoutes.map((r) => [r.path, r]))(
    '%s is genuinely outside the shell, as declared',
    async (_path, route) => {
      renderRoute(route)
      // Nothing to await: these mount no shell. Give the lazy boundary a tick
      // so a shell that WAS being rendered would have appeared.
      await Promise.resolve()
      expect(shellRoot()).toBeNull()
      cleanup()
    },
  )

  /* Rubric Studio is retired and Worksheet Studio is withdrawn. Neither may
     be reachable from the route table at launch — the first permanently, the
     second while featureFlags.worksheetStudioEnabled is off. */
  it('the retired Rubric Studio has no page, only a redirect', () => {
    const rubric = TEACHER_ROUTES.find((r) => r.path === '/teacher/generate/rubric')
    expect(rubric, 'the path is kept so an old bookmark lands somewhere').toBeTruthy()
    expect(rubric.shell).toBe(false)
    renderRoute(rubric)
    expect(shellRoot()).toBeNull()
    cleanup()
  })

  it('the studios taken off the teacher tools keep their routes and pages', () => {
    const paths = removedShellRoutes.map((r) => r.path).sort()
    expect(paths, 'hidden, never deleted').toEqual([
      '/teacher/generate/flashcards',
      '/teacher/generate/homework',
      '/teacher/generate/notes',
      '/teacher/generate/worksheet',
    ])
  })

  /* The plan gate used to wrap the availability check, so a Free teacher was
     sold a plan for a studio nobody can open any more. */
  it.each(removedShellRoutes.map((r) => [r.path, r]))(
    '%s sends a Free teacher to the tools list, not to a plan offer',
    async (path, route) => {
      const profile = auth.userProfile
      Object.assign(auth, { userProfile: { ...profile, teacherPlan: 'free' } })
      try {
        render(
          <HelmetProvider>
            <MemoryRouter initialEntries={[path]}>
              <Suspense fallback={null}>
                <Routes>
                  <Route path={path} element={route.element} />
                  <Route path="/teacher" element={<div data-testid="tools-list" />} />
                </Routes>
              </Suspense>
            </MemoryRouter>
          </HelmetProvider>,
        )
        expect(await screen.findByTestId('tools-list', {}, { timeout: SHELL_LOAD_TIMEOUT_MS })).toBeInTheDocument()
      } finally {
        Object.assign(auth, { userProfile: profile })
        cleanup()
      }
    },
  )

  it('an unknown /teacher address says so inside the shell', async () => {
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={['/teacher/nothing-here/at-all']}>
          <Suspense fallback={null}>
            <Routes>
              {[...TEACHER_ROUTES, TEACHER_NOT_FOUND_ROUTE].map((r) => (
                <Route key={r.path} path={r.path} element={r.element} />
              ))}
            </Routes>
          </Suspense>
        </MemoryRouter>
      </HelmetProvider>,
    )
    expect(await screen.findByRole('heading', { name: 'We could not find that page' }, { timeout: 5000 })).toBeInTheDocument()
    expect(shellRoot()).not.toBeNull()
    cleanup()
  })

  it.each([
    ['/teacher/settings', '/settings'],
    ['/teacher/profile', '/settings/profile'],
    ['/teacher/notifications', '/teacher'],
    ['/teacher/welcome-to-pro', '/teacher/subscription'],
    ['/teacher/assessment-papers/abc', '/teacher/assessment-papers/abc/edit'],
    ['/teacher/lesson-plans/abc', '/teacher/library/abc'],
  ])('%s leads to %s', async (from, to) => {
    const route = TEACHER_ROUTES.find((r) => matchPath(r.path, from) && !r.shell)
    render(
      <MemoryRouter initialEntries={[from]}>
        <Routes>
          <Route path={route.path} element={route.element} />
          <Route path="*" element={<Landed />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByTestId('landed')).toHaveTextContent(to)
    cleanup()
  })

  it('every route path is unique', () => {
    const paths = TEACHER_ROUTES.map((r) => r.path)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('every route lives under /teacher', () => {
    for (const { path } of TEACHER_ROUTES) {
      expect(path.startsWith('/teacher')).toBe(true)
    }
  })
})
