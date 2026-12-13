/**
 * The admin shell with the real menu registry: what an admin sees on a page.
 *
 * Since the 2026-12 regrouping the sidebar lists ENTRIES and a grouped entry
 * shows its pages as a tab row, so "which entry is current" can no longer be
 * left to each NavLink — on /admin/teachers the "Users" link points at
 * /admin/users and a NavLink would call it inactive. These tests pin the
 * answer the shell gives instead, on the pages an admin actually opens.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import AdminLayout from './AdminLayout'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    logout: vi.fn(),
    userProfile: { displayName: 'Ada Admin', email: 'ada@example.com' },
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

// Five aggregate count queries feed the badges. Each returns `count`, so the
// "content" badge — pending quizzes PLUS pending notes — reads 2 × count.
let count = 0
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  where: () => ({}),
  query: (ref) => ref,
  getCountFromServer: () => Promise.resolve({ data: () => ({ count }) }),
}))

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
  notif.set({ open: false, unreadCount: 0 })
})

describe('AdminLayout navigation', () => {
  it('lists 16 entries and the two view switches, not the old 36 rows', () => {
    renderAt('/admin')
    const labels = within(sidebar()).getAllByRole('link').map((a) => a.textContent.trim())
    expect(labels).toEqual([
      'Dashboard', 'Reports', 'Users',
      'Library', 'Notes Studio', 'Past papers', 'Visuals', 'Curriculum', 'Learner practice',
      'Review queue', 'AI agents', 'Suggestions',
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

  it('does not mark the Dashboard current on the pages beneath it', () => {
    renderAt('/admin/settings')
    expect(sidebarLink('Dashboard')).not.toHaveAttribute('aria-current')
    expect(sidebarLink('Settings')).toHaveAttribute('aria-current', 'page')
    expect(highlighted()).toEqual(['Settings'])
  })

  it('moves to a sibling page from the tab row, keeping the entry current', async () => {
    const user = userEvent.setup()
    renderAt('/admin/daily-quiz')
    await user.click(within(tabRow('Learner practice')).getByRole('link', { name: 'Spelling Ride' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/spelling-ride')
    expect(sidebarLink('Learner practice')).toHaveAttribute('aria-current', 'page')
    expect(highlighted()).toEqual(['Learner practice'])
    expect(within(tabRow('Learner practice')).getByRole('link', { name: 'Spelling Ride' })).toHaveAttribute('aria-current', 'page')
  })

  it('still puts the pending counts on the sidebar entries and their tabs', async () => {
    count = 3
    renderAt('/admin/approvals')
    await waitFor(() => expect(sidebarLink(/Review queue/)).toHaveTextContent('6'))
    expect(sidebarLink(/AI agents/)).toHaveTextContent('3')
    expect(sidebarLink(/Payments/)).toHaveTextContent('3')
    expect(sidebarLink(/Suggestions/)).toHaveTextContent('3')
    expect(within(tabRow('Review queue')).getByRole('link', { name: /Content queue/ })).toHaveTextContent('6')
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
    expect(within(waiting).getByRole('button', { name: /2 AI agent results to review/ })).toBeInTheDocument()
    // The learner/teacher preferences page has nothing to set for admin alerts.
    expect(within(dialog).queryByRole('button', { name: 'Notification settings' })).toBeNull()
    await user.click(within(waiting).getByRole('button', { name: /email drafts to approve/ }))
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/email-drafts')
    expect(notif.state.open).toBe(false)
  })
})
