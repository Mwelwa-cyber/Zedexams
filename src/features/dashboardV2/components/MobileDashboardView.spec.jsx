import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { TeacherLayout } from '../../teacherShell'
import TeacherDashboardV2 from '../pages/TeacherDashboardV2'
import MobileDashboardContent from './MobileDashboardView'
import { TOUR_STORAGE_KEY } from '../lib/onboardingTourCore'

// Every teacher navigation surface now asks studioAvailability which studios
// are on offer, and that reads settings/global. Stubbed to the LAUNCH state
// (no flags set → Worksheet Studio withdrawn, Rubric Studio retired).
vi.mock('../../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: { featureFlags: {} }, loaded: true, live: true }),
}))

// These specs exercise the mobile IA chrome — suppress the first-run tour
// (its own behaviour is covered in OnboardingTour.spec.jsx).
// The AI-recommendation dismiss store is keyed per signed-in teacher; the auth
// mock below has no current user, so the effective key is the :anon scope.
const REC_HIDDEN_KEY = 'zedexams:tdv2m-recs-hidden:anon'

beforeEach(() => {
  localStorage.setItem(TOUR_STORAGE_KEY, 'done')
  localStorage.removeItem(REC_HIDDEN_KEY)
  localStorage.removeItem('zedexams:teacher-recents:anon')
})

// Force the mobile information architecture regardless of jsdom viewport.
vi.mock('../../../shared/hooks/useIsMobile', () => ({ default: () => true }))
// Not part of the mobile IA under test, and it boots Firebase.
vi.mock('../../teacherShell/components/TeacherTopBar', () => ({ default: () => <div data-testid="topbar" /> }))
vi.mock('../../teacherShell/components/TeacherNotifications', () => ({ default: () => null }))
vi.mock('../../teacherShell/hooks/useLoginSessionRecorder', () => ({ default: () => {} }))
// The drawer's profile card belongs to the shell, so it shows the SIGNED-IN
// teacher (auth) — not mockData's TEACHER, which only drives the page content.
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    isTeacher: true,
    isAdmin: false,
    currentUser: { displayName: 'Mahenga Mwelwa', email: 'mahenga@example.com' },
    userProfile: { displayName: 'Mahenga Mwelwa', email: 'mahenga@example.com' },
    logout: vi.fn().mockResolvedValue(),
  }),
}))
vi.mock('../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ unreadCount: 3, open: false, setOpen: () => {} }),
}))

// The mobile header, drawer and dock are TeacherLayout's; the dashboard
// supplies only the content below them. Rendered together exactly as the
// route composes them.
function renderMobile() {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/teacher/dashboard-preview']}>
        <TeacherLayout variant="dashboard">
          <TeacherDashboardV2 />
        </TeacherLayout>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

// The term, checklist and AI card live inside the folded "This week" bar.
async function openWeek(user) {
  await user.click(screen.getByRole('button', { name: /^This week/ }))
}

describe('MobileDashboardView (via preview page)', () => {
  it('renders the mobile IA: greeting, folded week bar, every tool grouped, full-width dock', () => {
    renderMobile()
    // Desktop sidebar must never render on mobile
    expect(screen.queryByLabelText('Teacher navigation')).not.toBeInTheDocument()

    // Floating dock: Home, Register, Library, Assessments, Calendar — and no
    // separate orange Quick Create button any more.
    const dock = screen.getByRole('navigation', { name: 'Quick navigation' })
    for (const label of ['Home', 'Register', 'Library', 'Assessments', 'Calendar']) {
      expect(within(dock).getByText(label)).toBeInTheDocument()
    }
    expect(within(dock).queryByText('More')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quick create' })).not.toBeInTheDocument()

    // One-line greeting + plan pill
    expect(screen.getByRole('heading', { level: 1, name: /Mahenga/ })).toBeInTheDocument()
    expect(screen.getByText('Max Plan')).toBeInTheDocument()

    // The week is folded: bar shows counts only, no checklist/AI cards yet.
    const bar = screen.getByRole('button', { name: /^This week/ })
    expect(bar).toHaveAttribute('aria-expanded', 'false')
    expect(bar).toHaveAccessibleName(/checklist 0 of 4 done/)
    expect(screen.queryByText('This week’s checklist')).not.toBeInTheDocument()
    expect(screen.queryByText('AI Recommendation')).not.toBeInTheDocument()

    // Every tool, in the All Teacher Tools panels, on the dashboard itself.
    const tools = screen.getByRole('region', { name: 'All Teacher Tools' })
    for (const cat of ['Planning', 'Teaching Materials', 'Assessment', 'Planning & Setup']) {
      expect(within(tools).getByRole('region', { name: cat })).toBeInTheDocument()
    }
    expect(within(tools).getByRole('link', { name: /Lesson Plans/ })).toHaveAttribute('href', '/teacher/lesson-plans/new')
    expect(within(tools).getByRole('link', { name: /Class Register/ })).toHaveAttribute('href', '/teacher/attendance')
    // Tools taken off the teacher tools stay off the phone dashboard, and
    // Visual Studio is for admins only.
    for (const gone of [/Worksheets/, /Flashcards/, /Notes Studio/, /Homework/, /Visual Studio/]) {
      expect(within(tools).queryByRole('link', { name: gone })).toBeNull()
    }
    expect(within(tools).getByRole('link', { name: /Notes & Guides/ })).toHaveAttribute('href', '/teacher/notes-guides')
    // The old hero, recently-used row and shortcut card are gone.
    expect(screen.queryByText('Recently Used')).not.toBeInTheDocument()
    expect(screen.queryByText('Explore all studios and resources')).not.toBeInTheDocument()

    // Notification badge from the real feed hook
    expect(screen.getByRole('button', { name: 'Notifications, 3 unread' })).toBeInTheDocument()
  })

  it('opening "This week" shows the term, checklist and AI recommendation', async () => {
    const user = userEvent.setup()
    renderMobile()
    await openWeek(user)
    expect(screen.getByRole('button', { name: /^This week/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Jemareen Academy')).toBeInTheDocument()
    expect(screen.getByText(/Term 2 · Week 10 of 14/)).toBeInTheDocument()
    expect(screen.getByText('18 teaching days left')).toBeInTheDocument()
    expect(screen.getByText('This week’s checklist')).toBeInTheDocument()
    expect(screen.getByText('AI Recommendation')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^This week/ }))
    expect(screen.queryByText('This week’s checklist')).not.toBeInTheDocument()
  })

  it('Calendar dock tab links to the School Calendar (/teacher/calendar)', () => {
    renderMobile()
    const dock = screen.getByRole('navigation', { name: 'Quick navigation' })
    expect(within(dock).getByText('Calendar').closest('a')).toHaveAttribute('href', '/teacher/calendar')
  })

  it('Register dock tab links to the Class Register (/teacher/attendance)', () => {
    renderMobile()
    const dock = screen.getByRole('navigation', { name: 'Quick navigation' })
    const register = within(dock).getByText('Register').closest('a')
    expect(register).toHaveAttribute('href', '/teacher/attendance')
  })

  it('checklist shows every row, with nothing left behind a button', async () => {
    const user = userEvent.setup()
    renderMobile()
    await openWeek(user)
    const card = screen.getByRole('region', { name: 'This week’s checklist' })
    expect(within(card).getByText('0 of 4 done')).toBeInTheDocument()
    for (const row of ['Weekly Forecast: 2 of 5 days', 'Lesson Plans', 'Assessment Papers', 'Record of Work']) {
      expect(within(card).getByRole('link', { name: new RegExp(`^${row}`) })).toBeInTheDocument()
    }
    expect(within(card).queryByRole('button')).toBeNull()
  })

  it('AI recommendation is collapsed; tapping opens the detail sheet with actions', async () => {
    const user = userEvent.setup()
    renderMobile()
    await openWeek(user)
    // Collapsed: title + count badge visible, full text NOT rendered
    expect(screen.getByText('Mathematics is not planned yet')).toBeInTheDocument()
    expect(screen.queryByText(/Create a Scheme of Work using the Grade 4 syllabus/)).not.toBeInTheDocument()

    await user.click(screen.getByText('Mathematics is not planned yet'))
    const sheet = screen.getByRole('dialog', { name: 'AI Recommendation' })
    expect(within(sheet).getByText(/Create a Scheme of Work using the Grade 4 syllabus/)).toBeInTheDocument()
    const create = within(sheet).getByRole('link', { name: /Create Scheme/ })
    expect(create).toHaveAttribute('href', '/teacher/generate/scheme-of-work')
    expect(within(sheet).getByRole('button', { name: /Remind me later/ })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: /Dismiss/ })).toBeInTheDocument()
  })

  it('dismissing the recommendation hides it and remembers per device', async () => {
    const user = userEvent.setup()
    renderMobile()
    await openWeek(user)
    await user.click(screen.getByText('Mathematics is not planned yet'))
    const sheet = screen.getByRole('dialog', { name: 'AI Recommendation' })
    await user.click(within(sheet).getByRole('button', { name: /Dismiss/ }))
    expect(screen.queryByText('Mathematics is not planned yet')).not.toBeInTheDocument()
    expect(screen.getByText('No suggestions right now')).toBeInTheDocument()
    const stored = JSON.parse(localStorage.getItem(REC_HIDDEN_KEY))
    expect(stored['scheme-mathematics']).toBe('dismissed')
  })

  it('Search tools opens the full-screen launcher with categories and search', async () => {
    const user = userEvent.setup()
    renderMobile()
    await user.click(screen.getByRole('button', { name: 'Search tools' }))
    const toolsScreen = screen.getByRole('dialog', { name: 'All Teacher Tools' })
    // Opened to search, so the box is ready to type in.
    expect(within(toolsScreen).getByLabelText('Search teacher tools')).toHaveFocus()
    // Grouped categories from the canonical registry
    for (const cat of ['Planning', 'Teaching Materials', 'Assessment', 'Planning & Setup']) {
      expect(within(toolsScreen).getByRole('tab', { name: cat })).toBeInTheDocument()
    }
    expect(within(toolsScreen).getByLabelText('Search teacher tools')).toBeInTheDocument()
    // Routes preserved — e.g. Class Register still points at /teacher/attendance
    const register = within(toolsScreen).getByRole('link', { name: /Class Register/ })
    expect(register).toHaveAttribute('href', '/teacher/attendance')

    // Search narrows the grid
    await user.type(within(toolsScreen).getByLabelText('Search teacher tools'), 'guide')
    expect(within(toolsScreen).getByRole('link', { name: /Notes & Guides/ })).toBeInTheDocument()
    expect(within(toolsScreen).queryByRole('link', { name: /Class Register/ })).not.toBeInTheDocument()

    // Search must not be a back door into a studio the grid has hidden.
    await user.clear(within(toolsScreen).getByLabelText('Search teacher tools'))
    await user.type(within(toolsScreen).getByLabelText('Search teacher tools'), 'worksheet')
    expect(within(toolsScreen).queryByRole('link', { name: /Worksheets/ })).toBeNull()

    // Back button returns to the dashboard
    await user.click(within(toolsScreen).getByRole('button', { name: 'Back to dashboard' }))
    expect(screen.queryByRole('dialog', { name: 'All Teacher Tools' })).not.toBeInTheDocument()
  })

  it('drawer opens from the hamburger, keeps Dashboard above CREATE, closes on Escape', async () => {
    const user = userEvent.setup()
    renderMobile()

    const drawerRoot = document.querySelector('.tdv2m-drawer-root')
    expect(drawerRoot).not.toHaveClass('is-open')

    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(drawerRoot).toHaveClass('is-open')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus())
    // Page behind must not scroll while open
    expect(document.body.style.overflow).toBe('hidden')

    const nav = screen.getByRole('navigation', { name: 'Primary' })
    const html = nav.innerHTML
    expect(html.indexOf('Dashboard')).toBeGreaterThan(-1)
    expect(html.indexOf('Dashboard')).toBeLessThan(html.indexOf('Create'))
    expect(html.indexOf('Create')).toBeLessThan(html.indexOf('Manage'))
    expect(html.indexOf('Manage')).toBeLessThan(html.indexOf('Settings'))

    await user.keyboard('{Escape}')
    expect(drawerRoot).not.toHaveClass('is-open')
    expect(document.body.style.overflow).toBe('')
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveFocus()
  })

  it('drawer closes when a navigation item is selected', async () => {
    const user = userEvent.setup()
    renderMobile()
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    const nav = screen.getByRole('navigation', { name: 'Primary' })
    await user.click(within(nav).getByText('My Library'))
    expect(document.querySelector('.tdv2m-drawer-root')).not.toHaveClass('is-open')
  })

  it('profile card opens the account panel; Log out requires confirmation', async () => {
    const user = userEvent.setup()
    renderMobile()
    await user.click(screen.getByRole('button', { name: 'Open menu' }))

    const profile = screen.getByRole('button', { name: /Mahenga Mwelwa/ })
    expect(profile).toHaveAttribute('aria-haspopup', 'menu')
    expect(profile).toHaveAttribute('aria-expanded', 'false')

    await user.click(profile)
    const menu = screen.getByRole('menu', { name: 'Account' })
    expect(within(menu).getByText('mahenga@example.com')).toBeInTheDocument()
    expect(within(menu).getByRole('menuitemcheckbox', { name: /switch to dark/ })).toBeInTheDocument()

    await user.click(within(menu).getByRole('menuitem', { name: 'Log out' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Log out of ZedExams?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    // Still on the dashboard — no logout happened without confirmation
    expect(screen.getByRole('heading', { level: 1, name: /Mahenga/ })).toBeInTheDocument()
  })

  it('says the library did not load, with a Retry, and draws no conclusions from it', async () => {
    const user = userEvent.setup()
    const retry = vi.fn()
    render(
      <MemoryRouter>
        <MobileDashboardContent
          greeting={{ label: 'Good morning', name: 'Mahenga' }}
          recommendations={[]}
          checklist={[]}
          checklistError
          libraryError
          loadErrors={[{ id: 'feed-error', kind: 'error', title: "Couldn't load your library", body: 'Try again.', retry: true }]}
          onRetryFeed={retry}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText("Couldn't load your library")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retry).toHaveBeenCalledTimes(1)
    await openWeek(user)
    expect(screen.queryByText(/Nothing on your checklist/)).toBeNull()
    expect(screen.queryByText('No suggestions right now')).toBeNull()
  })

  it('holiday row wraps instead of ellipsising, so the reopen date is never cut off', async () => {
    // Between terms `hero.term` is null and `hero.nextTermOpens` carries the
    // reopen date — "School holiday · next term opens 9 September 2026" runs
    // well past one line on a phone. It must render on the wrapping class
    // (.tdv2m-week-holiday in dashboardV2.css), not the single-line rows.
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <MobileDashboardContent
          greeting={{ label: 'Good morning', name: 'Mahenga' }}
          hero={{ schoolName: 'Jemareen Academy', term: null, nextTermOpens: '9 September 2026' }}
          recommendations={[]}
          checklist={[]}
        />
      </MemoryRouter>,
    )
    await openWeek(user)
    const row = screen.getByText(/School holiday · next term opens 9 September 2026/).closest('p')
    expect(row).toHaveClass('tdv2m-week-holiday')
    expect(row).toHaveClass('tdv2m-week-row')
  })

  const content = (props) => render(
    <MemoryRouter>
      <MobileDashboardContent
        greeting={{ label: 'Good morning', name: 'Mahenga' }}
        recommendations={[]}
        checklist={[]}
        {...props}
      />
    </MemoryRouter>,
  )
  const CHECKLIST = [{ id: 'a', label: 'Lesson Plans', done: 0, total: 5, to: '/teacher/lesson-plans/new' }]
  const LAST = { title: 'Fractions', type: 'Lesson Plan', tool: 'lesson_plan', ago: '2d ago', to: '/teacher/library/p1' }

  it('while loading, says nothing about the teacher’s work', async () => {
    const user = userEvent.setup()
    const { container } = content({ loading: true, lastOpened: null })
    await openWeek(user)
    expect(screen.queryByText('No suggestions right now')).toBeNull()
    expect(screen.queryByText('Nothing on your checklist yet.')).toBeNull()
    expect(screen.getByText('Loading your checklist…')).toBeInTheDocument()
    // A tool that shows a count must not say NEW before the count is known.
    const papers = screen.getByRole('link', { name: /^Assessments/ })
    expect(papers.querySelector('.kind-new')).toBeNull()
    expect(container.querySelector('.tws-pill.is-skeleton')).not.toBeNull()
  })

  it('has one row back to the last document', () => {
    content({ lastOpened: LAST })
    const row = screen.getByRole('link', { name: 'Open your last document: Fractions' })
    expect(row).toHaveAttribute('href', '/teacher/library/p1')
    expect(row).toHaveTextContent('Lesson Plan · Saved 2d ago')
  })

  it('in the holiday names the next term and shows no "0 of 1"', () => {
    content({ holiday: true, checklistTitle: 'Get ready for Term 1', checklist: CHECKLIST })
    const bar = screen.getByRole('button', { name: 'Get ready for Term 1' })
    expect(bar).not.toHaveTextContent('0/1')
  })

  it('opened in the holiday, the checklist still counts nothing', async () => {
    const user = userEvent.setup()
    content({ holiday: true, checklistTitle: 'Get ready for Term 1', checklist: CHECKLIST })
    await user.click(screen.getByRole('button', { name: 'Get ready for Term 1' }))
    const card = screen.getByRole('region', { name: 'Get ready for Term 1' })
    expect(within(card).getByRole('link', { name: 'Lesson Plans' })).toBeInTheDocument()
    expect(card).not.toHaveTextContent('0 of 1 done')
    expect(card).not.toHaveTextContent('0/5')
  })

  it('asks a teacher with no classes for them, and leaves the suggestions out', async () => {
    const user = userEvent.setup()
    content({ needsProfile: true })
    expect(screen.getByRole('link', { name: /Add my classes/ })).toHaveAttribute('href', '/settings/teaching-profile')
    await openWeek(user)
    expect(screen.queryByText('AI Recommendation')).toBeNull()
  })
})

// jsdom applies no stylesheet, so these hold the rules as text; the look was
// checked in a real browser at 390 px.
describe('phone rules in dashboardV2.css', () => {
  const css = readFileSync('src/shared/styles/dashboardV2.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const rulesFor = (selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors]) => selectors.split(',').some((s) => s.trim() === selector))
    .map(([, selectors, body]) => ({ selectors: selectors.trim(), body }))

  it('a finished checklist row keeps its small green tick', () => {
    const rules = rulesFor('.tdv2m-check-done')
    expect(rules).toHaveLength(1)
    expect(rules[0].selectors).toBe('.tdv2m-check-done') // a deleted rule once joined it to the label's
    expect(rules[0].body).toMatch(/color: var\(--green\)/)
    expect(rules[0].body).toMatch(/flex-shrink: 0/)
  })

  // The body behind #root wears the reading theme: on Midnight it showed as a
  // black band above a light teacher page.
  it('the room made for the header is the colour of the page', () => {
    const [rule] = rulesFor('html[data-teacher-mobile-header] #root')
    expect(rule.body).toMatch(/padding-top: var\(--teacher-mobile-header-h/)
    expect(rule.body).toMatch(/background-color: var\(--zt-surface\)/)
  })
})
