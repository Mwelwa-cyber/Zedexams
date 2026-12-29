/**
 * LearnerNotificationsPage.spec — the prototype-v6 notification centre
 * (step 10). Pins: Today/Earlier grouping, unread accent + mark-all-read,
 * tap = mark read + deep-link via action.url, and the all-caught-up
 * empty state. The data layer is the existing NotificationContext.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const markRead = vi.fn()
const markAllRead = vi.fn()
const removeAll = vi.fn()
const loadMore = vi.fn()
let mockValue

vi.mock('../../../contexts/NotificationContext', () => ({
  useNotifications: () => mockValue,
}))

import LearnerNotificationsPage from './LearnerNotificationsPage'

const HOUR = 60 * 60 * 1000

// ── The clock is FROZEN, and it has to be frozen HERE ────────────────
//
// This suite groups notifications into "Today" and "Earlier", and the
// fixture below used `Date.now() - 1 * HOUR` for a row it then asserted
// was in Today. That is false for the first hour of any local day: run
// the suite at 00:49 and "an hour ago" is yesterday, so the row lands in
// Earlier and the test fails. CI runs in UTC, so this put the whole repo
// in a nightly red window — every PR, not just the one that noticed.
//
// Freezing at MODULE SCOPE rather than in `beforeEach` is the load-bearing
// part: the fixture consts are evaluated when this module is imported,
// which is long before any hook runs. Freeze in a hook and the fixture
// still reads the real clock while the COMPONENT reads the fake one —
// which is worse than the bug, because the two would disagree.
//
// `toFake: ['Date']` leaves setTimeout/queueMicrotask real, so Testing
// Library's async utilities keep working; only the calendar is pinned.
// The instant is written WITHOUT a trailing Z so it is parsed as local
// time — 09:00 wherever the suite runs — which is what makes "N hours
// ago is still today" true in every timezone rather than only in UTC.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-05-14T09:00:00'))

const now = Date.now()
const todayMorning = new Date(now)
todayMorning.setHours(6, 30, 0, 0)

const seed = [
  {
    id: 'n1',
    category: 'assessments',
    title: 'Exams in 12 days',
    body: 'Term 2 exams start soon. Tap to see your timetable.',
    read: false,
    action: { label: 'Timetable', url: '/timetable' },
    createdAt: { toMillis: () => now - 1 * HOUR },
  },
  {
    id: 'n2',
    category: 'learning',
    title: "Today's quiz is ready",
    body: 'Keep your streak alive!',
    read: true,
    action: null,
    createdAt: { toMillis: () => todayMorning.getTime() },
  },
  {
    id: 'n3',
    category: 'announcements',
    title: 'New badge: Number Ninja',
    body: 'See it on your shelf.',
    read: true,
    action: { label: 'Games', url: '/games' },
    createdAt: { toMillis: () => now - 30 * HOUR },
  },
]

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/notifications']}>
      <Routes>
        <Route path="/notifications" element={<LearnerNotificationsPage />} />
        <Route path="/timetable" element={<div>TIMETABLE ROUTE</div>} />
        <Route path="/dashboard" element={<div>HOME ROUTE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  markRead.mockClear()
  markAllRead.mockClear()
  removeAll.mockClear()
  mockValue = {
    notifications: seed,
    unreadCount: 1,
    loading: false,
    hasMore: false,
    loadMore,
    markRead,
    markAllRead,
    removeAll,
  }
})

describe('LearnerNotificationsPage (prototype-v6)', () => {
  it('groups into Today and Earlier and accents unread cards', () => {
    renderPage()
    const today = screen.getByRole('region', { name: 'Today' })
    const earlier = screen.getByRole('region', { name: 'Earlier' })
    expect(within(today).getByText('Exams in 12 days')).toBeInTheDocument()
    expect(within(today).getByText("Today's quiz is ready")).toBeInTheDocument()
    expect(within(earlier).getByText('New badge: Number Ninja')).toBeInTheDocument()
    const unread = within(today).getByText('Exams in 12 days').closest('button')
    expect(unread.classList.contains('is-unread')).toBe(true)
  })

  it('"Clear all" asks once before it destroys anything', () => {
    // The prototype clears on one tap because its own "Show demo
    // notifications" button puts everything back. The real app has no
    // undo, so the control asks — still one control, in the same place.
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(removeAll).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Tap again to clear' }))
    expect(removeAll).toHaveBeenCalledTimes(1)
  })

  it('the confirm lapses on its own, so a stray tap cannot arm a later one', () => {
    vi.useFakeTimers()
    try {
      renderPage()
      fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
      act(() => { vi.advanceTimersByTime(4500) })
      expect(screen.getByRole('button', { name: 'Clear all' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
      expect(removeAll).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('tapping a card marks it read and deep-links to its action url', () => {
    renderPage()
    fireEvent.click(screen.getByText('Exams in 12 days').closest('button'))
    expect(markRead).toHaveBeenCalledWith('n1')
    expect(screen.getByText('TIMETABLE ROUTE')).toBeInTheDocument()
  })

  it('a message that opens nothing is a plain card, not a button; one that opens a page shows an arrow', () => {
    renderPage()
    expect(screen.getByText("Today's quiz is ready").closest('button')).toBeNull()
    fireEvent.click(screen.getByText("Today's quiz is ready"))
    expect(markRead).not.toHaveBeenCalled() // read already
    expect(screen.queryByText('TIMETABLE ROUTE')).not.toBeInTheDocument()
    expect(screen.getByText('Exams in 12 days').closest('button').querySelector('.lhx-notif-go')).not.toBeNull()
  })

  it('an unread plain card marks itself read once it has been seen, and a link waits for its tap', () => {
    vi.useFakeTimers()
    try {
      mockValue = { ...mockValue, notifications: seed.map((n) => ({ ...n, read: false })) }
      renderPage()
      expect(markRead).not.toHaveBeenCalled()
      act(() => { vi.advanceTimersByTime(3100) })
      expect(markRead.mock.calls).toEqual([['n2']])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a feed that failed to load says so instead of "all caught up"', () => {
    mockValue = { ...mockValue, notifications: [], unreadCount: 0, feedError: true }
    renderPage()
    expect(screen.getByRole('alert')).toHaveTextContent(/couldn.t load/i)
    expect(screen.queryByText(/all caught up/i)).not.toBeInTheDocument()
  })

  it('shows the all-caught-up empty state when the feed is empty', () => {
    mockValue = { ...mockValue, notifications: [], unreadCount: 0 }
    const { container } = renderPage()
    expect(container.querySelector('.blop-friend')).toBeInTheDocument()
    expect(container.querySelector('img[src*="zed-"]')).toBeNull()
    expect(screen.getByText(/all caught up/i)).toBeInTheDocument()
  })

  it('offers Show earlier when the context has more pages', () => {
    mockValue = { ...mockValue, hasMore: true }
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /show earlier/i }))
    expect(loadMore).toHaveBeenCalledTimes(1)
  })
})
