/**
 * Who the learner tab bar is drawn for.
 *
 * ## The bug, as a user met it
 *
 * `/papers` and `/games` are public routes that mount `LearnerLayout`, so the
 * learner shell — and this bar — is what a TEACHER sees when they open the
 * past-paper archive on their phone, where this bar is the whole navigation.
 * Home pointed at `/dashboard` for every account, and `LearnerOnlyRoute`
 * refuses `/dashboard` to a teacher. So tapping Home, the obvious control for
 * "take me back to my part of the app", answered "Teacher accounts stay in
 * the teacher portal" — rendered inside this very shell, this bar still along
 * the bottom of it. Reported from the Android build, which is where it bites:
 * on a desktop the same tabs are a sidebar beside a page with other exits.
 *
 * ## What is asserted, and why it is the rendered href
 *
 * The resolver is unit-tested in `test:learner-tabs`. What that cannot see is
 * whether the shell asks it the right question — which is where the bug
 * actually lived, since `resolveLearnerTabs` did not exist and the shell read
 * no profile at all. So these render the real shell against real auth states
 * and read the destinations back off the DOM.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }))
// The shell also draws the plan reminder, which reads entitlements (Firestore).
// This file is about the tab bar, so the reminder is stubbed out; its own
// behaviour is in PlanReminder.spec.jsx.
vi.mock('./PlanReminder', () => ({ default: () => null }))

const mockAuth = { currentUser: null, userProfile: null }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))

import LearnerShell from './LearnerShell'

function signedInAs(role, extra = {}) {
  mockAuth.currentUser = { uid: 'u1' }
  mockAuth.userProfile = { role, ...extra }
  // As AuthContext derives them: an admin counts as a teacher too.
  mockAuth.isAdmin = ['admin', 'superAdmin'].includes(role)
  mockAuth.isTeacher = role === 'teacher' || mockAuth.isAdmin
}

function mount(path = '/papers') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <LearnerShell><div>PAGE</div></LearnerShell>
    </MemoryRouter>,
  )
  // The tabs alone: a visitor's buttons, the Terms list and the account links
  // are other parts of the same menu.
  return [...screen.getByLabelText('Learner navigation').querySelectorAll('.lhx-nav-inner a')]
    // The accessible name is the tab's full name; on a renamed tab the phone
    // bar's short word is a second, aria-hidden span (see the test below).
    .map((a) => ({ label: a.getAttribute('aria-label'), to: a.getAttribute('href') }))
}

beforeEach(() => {
  mockAuth.currentUser = null
  mockAuth.userProfile = null
  mockAuth.authReady = undefined
  mockAuth.isAdmin = undefined
  mockAuth.isTeacher = undefined
})

describe('the learner tab bar, by audience', () => {
  it('gives a learner the five-tab IA unchanged', () => {
    signedInAs('learner')
    expect(mount('/papers')).toEqual([
      { label: 'Home', to: '/dashboard' },
      { label: 'Papers', to: '/papers' },
      { label: 'Study notes', to: '/notes' },
      { label: 'Educational games', to: '/games' },
      { label: 'My progress', to: '/progress' },
    ])
  })

  it('sends a teacher Home to the teacher portal, and offers no learner-only tab', () => {
    signedInAs('teacher')
    const tabs = mount('/papers')

    // The reported bug, stated as the assertion that would have caught it.
    expect(tabs.find((t) => t.label === 'Home').to).toBe('/teacher')
    expect(tabs.map((t) => t.to)).not.toContain('/dashboard')
    expect(tabs.map((t) => t.to)).not.toContain('/notes')
    // …and Papers is still reachable, so the bar is a way out rather than a
    // wall: hiding it entirely would strand a teacher on a shell that carries
    // no header of its own.
    // No Games: a teacher is here for the past papers (owner, 2026-12-27).
    expect(tabs.map((t) => t.to)).toEqual(['/teacher', '/papers'])
  })

  it('keeps Educational games for a guardian', () => {
    signedInAs('parent')
    expect(mount('/papers').map((t) => t.to)).toEqual(['/family', '/papers', '/games'])
  })

  it('sends a guardian Home to the family portal', () => {
    signedInAs('parent')
    expect(mount('/papers').find((t) => t.label === 'Home').to).toBe('/family')
  })

  it('leaves an admin previewing the learner app on /dashboard', () => {
    // An admin passes LearnerOnlyRoute on role alone, and reaches the learner
    // side deliberately (the admin nav's "Learner view"). Retargeting their
    // Home to /admin would eject them from the preview they just opened.
    signedInAs('superAdmin')
    expect(mount('/dashboard')).toEqual([
      { label: 'Home', to: '/dashboard' },
      { label: 'Papers', to: '/papers' },
      { label: 'Study notes', to: '/notes' },
      { label: 'Educational games', to: '/games' },
      { label: 'My progress', to: '/progress' },
    ])
  })

  it('shows the full name in the sidebar and the short word in the phone bar', () => {
    // The owner's renames (2026-12). The phone bar has about 55px a tab, so
    // a renamed tab carries both words and CSS shows one per width.
    signedInAs('learner')
    mount('/papers')
    const games = screen.getByRole('link', { name: 'Educational games' })
    expect(games.querySelector('.lhx-nav-label-long').textContent).toBe('Educational games')
    expect(games.querySelector('.lhx-nav-label-short').textContent).toBe('Games')
    expect(games.querySelector('.lhx-nav-label-short')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('link', { name: 'Study notes' }).querySelector('.lhx-nav-label-short').textContent).toBe('Notes')
    expect(screen.getByRole('link', { name: 'My progress' }).querySelector('.lhx-nav-label-short').textContent).toBe('Progress')
    // An unrenamed tab is one plain label.
    const papers = screen.getByRole('link', { name: 'Papers' })
    expect(papers.querySelector('.lhx-nav-label-short')).toBeNull()
    expect(papers.textContent).toBe('Papers')
  })

  it('gives a visitor all five tabs: Home is the front page, a tab that needs an account names sign-in', () => {
    mockAuth.authReady = true
    expect(mount('/papers').filter((t) => t.label).map((t) => t.to))
      .toEqual(['/', '/papers', '/login?next=%2Fnotes', '/games', '/login?next=%2Fprogress'])
  })

  it('offers a visitor Sign in and Create free account, back to the page they are on', () => {
    mockAuth.authReady = true
    mount('/papers?grade=12')
    const next = '?next=%2Fpapers%3Fgrade%3D12'
    // One at the top of a phone, one in the computer's side menu (CSS shows one).
    expect(screen.getAllByRole('link', { name: 'Sign in' }).map((a) => a.getAttribute('href'))).toEqual([`/login${next}`, `/login${next}`])
    expect(screen.getByRole('link', { name: 'Create free account' })).toHaveAttribute('href', `/register${next}`)
  })

  it('never flashes Sign in at a learner whose sign-in is being restored', () => {
    mockAuth.authReady = false
    window.localStorage.setItem('auth:hasSession', '1')
    expect(mount('/papers').map((t) => t.to)).toEqual(['/dashboard', '/papers', '/notes', '/games', '/progress'])
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull()
    window.localStorage.removeItem('auth:hasSession')
  })

  it('keeps all five tabs while the profile is still loading', () => {
    // Signed in, profile not yet read. The guard waits for the profile before
    // deciding anything; the bar must not decide sooner and flick a teacher's
    // Home tab from /dashboard to /teacher a moment after they look at it.
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = null
    expect(mount('/papers').map((t) => t.to)).toEqual(['/dashboard', '/papers', '/notes', '/games', '/progress'])
  })

  it('says how much room it takes only while it is on the page', () => {
    signedInAs('learner')
    const room = () => document.documentElement.style.getPropertyValue('--lhx-bar-h')
    const { unmount } = render(<MemoryRouter initialEntries={['/papers']}><LearnerShell>x</LearnerShell></MemoryRouter>)
    expect(room()).toBe('76px')
    unmount()
    expect(room()).toBe('')
  })
})

describe('Profile and Settings at the foot of the computer sidebar', () => {
  const accountLinks = () => [...document.querySelectorAll('.zs-side-account a')]
    .map((a) => [a.textContent, a.getAttribute('href')])
  const both = [['Profile', '/profile'], ['Settings', '/settings']]

  it('offers both to a learner and to an admin in Learner view', () => {
    for (const role of ['learner', 'student', 'admin', 'superAdmin']) {
      signedInAs(role)
      const { unmount } = render(<MemoryRouter initialEntries={['/papers']}><LearnerShell>x</LearnerShell></MemoryRouter>)
      expect(accountLinks(), role).toEqual(both)
      unmount()
    }
  })

  it('offers neither where they would not open the learner app', () => {
    const cases = [
      ['a visitor', null, null],
      ['a teacher', { uid: 'u1' }, { role: 'teacher' }],
      ['a grown-up', { uid: 'u1' }, { role: 'parent' }],
      ['a profile still loading', { uid: 'u1' }, null],
    ]
    for (const [who, user, profile] of cases) {
      Object.assign(mockAuth, { currentUser: user, userProfile: profile, authReady: true })
      const { unmount } = render(<MemoryRouter initialEntries={['/papers']}><LearnerShell>x</LearnerShell></MemoryRouter>)
      expect(accountLinks(), who).toEqual([])
      unmount()
    }
  })

  it('lights the page it is on, and leaves Home lit for the phone bar only', () => {
    signedInAs('learner')
    for (const [path, name] of [['/profile', 'Profile'], ['/settings', 'Settings'], ['/settings/background', 'Settings']]) {
      const { unmount } = render(<MemoryRouter initialEntries={[path]}><LearnerShell>x</LearnerShell></MemoryRouter>)
      const lit = [...document.querySelectorAll('.zs-side-account .is-active')].map((a) => a.textContent)
      expect(lit, path).toEqual([name])
      expect(screen.getByRole('link', { name: 'Home' })).toHaveClass('is-owner', 'is-owner-phone')
      unmount()
    }
    // A page the sidebar does not name still lights its tab everywhere.
    render(<MemoryRouter initialEntries={['/notifications']}><LearnerShell>x</LearnerShell></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Home' })).toHaveClass('is-owner')
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveClass('is-owner-phone')
  })
})
