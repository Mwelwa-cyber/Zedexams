/**
 * The admin shell with the real menu registry: what an admin sees on a page.
 *
 * Since the 2026-12 regrouping the sidebar lists ENTRIES and a grouped entry
 * shows its pages as a tab row, so "which entry is current" can no longer be
 * left to each NavLink — on /admin/teachers the "Users" link points at
 * /admin/users and a NavLink would call it inactive. These tests pin the
 * answer the shell gives instead, on the pages an admin actually opens.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import AdminLayout from './AdminLayout'
import { setActiveShellNavGuard } from '../../../shared/utils/shellNavGuardCore'

const profile = vi.hoisted(() => ({ role: 'admin', logout: vi.fn() }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    logout: profile.logout,
    userProfile: { displayName: 'Ada Admin', email: 'ada@example.com', role: profile.role },
  }),
}))
vi.mock('../../../firebase/config', () => ({ db: {} }))

// The bell reads the app-wide NotificationProvider (main.jsx). A tiny shared
// store stands in for it, so the bell that opens the centre and the centre
// itself see the same `open`.
const notif = vi.hoisted(() => {
  const listeners = new Set()
  const state = { open: false, unreadCount: 0 }
  return {
    state,
    set(patch) { Object.assign(state, patch); listeners.forEach((l) => l()) },
    subscribe(l) { listeners.add(l); return () => listeners.delete(l) },
  }
})
vi.mock('../../../contexts/NotificationContext', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
    useNotifications: () => {
      const open = useSyncExternalStore(notif.subscribe, () => notif.state.open)
      const unreadCount = useSyncExternalStore(notif.subscribe, () => notif.state.unreadCount)
      return {
        notifications: [], unreadCount, loading: false, feedError: false, hasMore: false, open,
        setOpen: (v) => notif.set({ open: v }),
        loadMore: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn(), remove: vi.fn(), removeAll: vi.fn(),
      }
    },
  }
})

// The aggregate counts behind the numbers. Each returns `count` unless `counts`
// names its query, written "collection field=value field=value".
let count = 0
let counts = {}
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => name,
  where: (field, _op, value) => `${field}=${value}`,
  query: (...parts) => parts.join(' '),
  getCountFromServer: (q) => {
    // No Special Papers waiting, unless a test names them.
    const n = counts[q] ?? (q.includes(' subject=') ? 0 : count)
    return n === 'fail' ? Promise.reject(new Error('offline')) : Promise.resolve({ data: () => ({ count: n }) })
  },
  // The AI limit's level: nothing noted this month.
  doc: (_db, ...path) => path.join('/'),
  getDoc: () => Promise.resolve({ exists: () => false, data: () => undefined, metadata: { fromCache: false } }),
}))
const REPORTS = 'contactMessages status=new'
const SAFETY = `${REPORTS} category=child_safety`

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AdminLayout>
        <Where />
      </AdminLayout>
    </MemoryRouter>,
  )
}

/** The desktop sidebar's nav (the mobile drawer only mounts when opened). */
const sidebar = () => document.querySelector('aside nav')
const sidebarLink = (name) => within(sidebar()).getByRole('link', { name })
const tabRow = (entryLabel) => screen.queryByRole('navigation', { name: `${entryLabel} pages` })
// The class that paints the highlight. Asserted alongside aria-current: the
// two are separate attributes, and a highlight on the wrong row is exactly
// the failure a sighted admin would see while a screen reader heard nothing.
const HIGHLIGHT = 'is-active'
/** Every sidebar link currently painted as the current page. */
const highlighted = () => [...sidebar().querySelectorAll(`a.${HIGHLIGHT}`)].map((a) => a.textContent.trim())

beforeEach(() => {
  count = 0
  counts = {}
  profile.role = 'admin'
  notif.set({ open: false, unreadCount: 0 })
})

describe('AdminLayout navigation', () => {
  it('lists 16 entries and the two view switches, not the old 36 rows', () => {
    renderAt('/admin')
    const labels = within(sidebar()).getAllByRole('link').map((a) => a.textContent.trim())
    expect(labels).toEqual([
      'Dashboard', 'Reports', 'Users',
      'Library', 'Notes Studio', 'Past papers', 'Visuals', 'Curriculum', 'Learner practice',
      'Review queue', 'AI agents', 'Inbox',
      'Payments', 'Settings', 'Announcements', 'Activity log',
      'Teacher view', 'Learner view',
    ])
  })

  it('on a grouped page, marks the entry in the sidebar and the page in the tab row', () => {
    renderAt('/admin/teachers')
    expect(sidebarLink('Users')).toHaveAttribute('aria-current', 'page')
    expect(sidebarLink('Dashboard')).not.toHaveAttribute('aria-current')
    expect(highlighted()).toEqual(['Users'])

    const tabs = within(tabRow('Users')).getAllByRole('link')
    expect(tabs.map((a) => a.textContent)).toEqual(['All users', 'Learners', 'Teachers', 'Admins'])
    expect(within(tabRow('Users')).getByRole('link', { name: 'Teachers' })).toHaveAttribute('aria-current', 'page')
    expect(within(tabRow('Users')).getByRole('link', { name: 'All users' })).not.toHaveAttribute('aria-current')
    expect(within(tabRow('Users')).getByRole('link', { name: 'Teachers' })).toHaveClass(HIGHLIGHT)
    expect(within(tabRow('Users')).getByRole('link', { name: 'All users' })).not.toHaveClass(HIGHLIGHT)
    // The page itself still renders under the row.
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/teachers')
  })

  it('keeps the entry current on a detail page below one of its tabs', () => {
    renderAt('/admin/agents/jobs/job-42')
    expect(sidebarLink('AI agents')).toHaveAttribute('aria-current', 'page')
    expect(highlighted()).toEqual(['AI agents'])
    expect(within(tabRow('AI agents')).getByRole('link', { name: 'AI agents' })).toHaveAttribute('aria-current', 'page')
  })

  it('shows no tab row on a page that has no siblings', () => {
    renderAt('/admin/papers')
    expect(sidebarLink('Past papers')).toHaveAttribute('aria-current', 'page')
    expect(highlighted()).toEqual(['Past papers'])
    expect(screen.queryByRole('navigation', { name: / pages$/ })).toBeNull()
  })

  it('tells window-sized pages how much room the tab row takes — and nothing where there is no row', () => {
    // CBC KB sizes its panes as calc(100vh - 160px - var(--admin-section-tabs-space)).
    const { unmount } = renderAt('/admin/cbc-kb')
    expect(tabRow('Curriculum')).not.toBeNull()
    expect(document.querySelector('.studio-shell').style.getPropertyValue('--admin-section-tabs-space'))
      .toBe('calc(3.5rem + 1.25rem)')
    unmount()
    renderAt('/admin/papers')
    expect(document.querySelector('.studio-shell').style.getPropertyValue('--admin-section-tabs-space')).toBe('')
  })

  it('the account menu asks a page with unsaved work before it leaves or signs out', async () => {
    const user = userEvent.setup()
    const guard = vi.fn(() => false)
    const clear = setActiveShellNavGuard(guard)
    renderAt('/admin/settings')
    for (const name of ['My account', 'Sign out']) {
      if (!screen.queryByRole('menu', { name: 'Account' })) await user.click(screen.getByRole('button', { name: /Ada Admin/ }))
      await user.click(screen.getByRole('menuitem', { name }))
    }
    expect(guard).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/settings')
    expect(profile.logout).not.toHaveBeenCalled()
    clear()
  })

  it('does not mark the Dashboard current on the pages beneath it', () => {
    renderAt('/admin/settings')
    expect(sidebarLink('Dashboard')).not.toHaveAttribute('aria-current')
    expect(sidebarLink('Settings')).toHaveAttribute('aria-current', 'page')
    expect(highlighted()).toEqual(['Settings'])
  })

  it('moves to a sibling page from the tab row, keeping the entry current', async () => {
    const user = userEvent.setup()
    renderAt('/admin/daily-quiz')
    await user.click(within(tabRow('Learner practice')).getByRole('link', { name: 'Spelling words' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/spelling')
    expect(sidebarLink('Learner practice')).toHaveAttribute('aria-current', 'page')
    expect(highlighted()).toEqual(['Learner practice'])
    expect(within(tabRow('Learner practice')).getByRole('link', { name: 'Spelling words' })).toHaveAttribute('aria-current', 'page')
  })

  it('puts the pending counts on the tabs, and their sum on the entry', async () => {
    count = 3
    counts = { [SAFETY]: 0 }
    renderAt('/admin/approvals')
    // Pending quizzes and pending notes (3 + 3), and questions to review (3).
    await waitFor(() => expect(sidebarLink(/Review queue/)).toHaveTextContent('9'))
    expect(within(tabRow('Review queue')).getByRole('link', { name: /Content queue/ })).toHaveTextContent('6')
    expect(within(tabRow('Review queue')).getByRole('link', { name: /Question review/ })).toHaveTextContent('3')
    expect(sidebarLink(/AI agents/)).toHaveTextContent('3') // email drafts
    expect(sidebarLink(/Payments/)).toHaveTextContent('6') // to check + open problems
    expect(sidebarLink(/Inbox/)).toHaveTextContent('9')
    expect(sidebar().querySelector('.is-urgent')).toBeNull()
  })

  it('shows a new problem report on the Inbox, in red when it is about a child’s safety', async () => {
    counts = { [REPORTS]: 1, [SAFETY]: 1 }
    renderAt('/admin/feedback')
    await waitFor(() => expect(sidebarLink(/Inbox/)).toHaveTextContent('1'))
    expect(sidebarLink(/Inbox/).querySelector('.adm-badge')).toHaveClass('is-urgent')
    expect(within(tabRow('Inbox')).getByRole('link', { name: /Problem reports/ }).querySelector('.adm-badge')).toHaveClass('is-urgent')
  })

  it('keeps the last number when a later count fails', async () => {
    counts = { [REPORTS]: 2 }
    renderAt('/admin')
    await waitFor(() => expect(sidebarLink(/Inbox/)).toHaveTextContent('2'))
    counts = { [REPORTS]: 'fail' }
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(sidebarLink(/Inbox/)).toHaveTextContent('2')
  })

  it('names the two settings pages apart, and a super admin as one', async () => {
    profile.role = 'superAdmin'
    const user = userEvent.setup()
    renderAt('/admin')
    const me = screen.getByRole('button', { name: /Ada Admin/ })
    expect(me).toHaveTextContent('Super admin')
    await user.click(me)
    expect(screen.getByRole('menuitem', { name: 'Site settings' })).toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: 'My account' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/account')
  })
})

describe('AdminLayout on a phone', () => {
  const realMatchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = (q) => ({ matches: q.includes('max-width: 767px'), media: q, addEventListener() {}, removeEventListener() {} })
  })
  afterEach(() => { window.matchMedia = realMatchMedia })

  it('makes room for its header on the whole page, so a notice above it is not covered', () => {
    const { unmount } = renderAt('/admin')
    expect(document.documentElement.dataset.teacherMobileHeader).toBe('shown')
    expect(document.querySelector('main').className).not.toMatch(/\bpt-/)
    unmount()
    expect(document.documentElement.dataset.teacherMobileHeader).toBeUndefined()
  })

  it('takes the keyboard into the menu and back, and keeps it out while the menu is closed', async () => {
    const user = userEvent.setup()
    renderAt('/admin')
    const drawer = document.querySelector('.tdv2m-drawer-root')
    expect(drawer).toHaveAttribute('inert')
    const open = screen.getByRole('button', { name: 'Open admin navigation' })
    await user.click(open)
    expect(drawer).not.toHaveAttribute('inert')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close admin navigation' }))
    expect(within(drawer).getByRole('link', { name: /My account/ })).toHaveAttribute('href', '/admin/account')
    await user.keyboard('{Escape}')
    expect(document.activeElement).toBe(open)
  })
})

describe('AdminLayout notification bell', () => {
  const bell = () => document.querySelector('.adm-topbar button.adm-bell')

  it('puts a bell in the top bar, with the unread count on it', async () => {
    notif.set({ unreadCount: 4 })
    renderAt('/admin')
    expect(bell()).not.toBeNull()
    expect(bell()).toHaveAccessibleName(/Notifications, 4 unread/)
    expect(bell()).toHaveTextContent('4')
  })

  it('opens the centre with what is waiting on the admin, and each row goes to its page', async () => {
    const user = userEvent.setup()
    count = 2
    renderAt('/admin')
    await waitFor(() => expect(bell()).toHaveAccessibleName(/waiting on you/))
    await user.click(bell())
    const dialog = screen.getByRole('dialog', { name: 'Notifications' })
    const waiting = within(dialog).getByRole('region', { name: 'Waiting on you' })
    expect(within(waiting).getByRole('button', { name: /2 email drafts to approve/ })).toBeInTheDocument()
    expect(within(waiting).getByRole('button', { name: /2 payments to check/ })).toBeInTheDocument()
    // The learner/teacher preferences page has nothing to set for admin alerts.
    expect(within(dialog).queryByRole('button', { name: 'Notification settings' })).toBeNull()
    await user.click(within(waiting).getByRole('button', { name: /email drafts to approve/ }))
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/email-drafts')
    expect(notif.state.open).toBe(false)
  })
})
