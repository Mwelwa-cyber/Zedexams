/**
 * The admin bell on its own: what the number means, what the dot means, and
 * the "Waiting on you" rows. AdminLayout.spec.jsx covers it inside the shell.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import AdminNotificationBell, { AdminWaitingList } from './AdminNotificationBell'
import { waitingRows, waitingTotal, waitingUnknown } from '../lib/waitingItems'

const notif = { unreadCount: 0, open: false, setOpen: vi.fn() }
vi.mock('../../../contexts/NotificationContext', () => ({
  useNotifications: () => notif,
}))
// The centre is the shared feature component; only the bell is under test.
vi.mock('../../notifications', () => ({ NotificationCenter: () => null }))

beforeEach(() => {
  notif.unreadCount = 0
  notif.open = false
  notif.setOpen = vi.fn()
})

const renderBell = (badges, variant) => render(
  <MemoryRouter><AdminNotificationBell badges={badges} variant={variant} /></MemoryRouter>,
)

describe('waiting rows', () => {
  it('keeps only what has something waiting, most urgent first', () => {
    const rows = waitingRows({ payments: 1, emailDrafts: 3, agents: 0, feedback: 2 })
    expect(rows.map((r) => r.key)).toEqual(['payments', 'emailDrafts', 'feedback'])
    expect(waitingTotal({ payments: 1, emailDrafts: 3, feedback: 2 })).toBe(6)
    expect(waitingRows(undefined)).toEqual([])
    // Problem and child safety reports have their own row, above suggestions.
    expect(waitingRows({ feedback: 1, reports: 2 }).map((r) => [r.key, r.to])).toEqual([
      ['otherReports', '/admin/reports'],
      ['feedback', '/admin/feedback'],
    ])
  })

  it('gives a child safety report its own row on top, counted once', () => {
    const rows = waitingRows({ reports: 3, childSafety: 1, incidents: 1 })
    expect(rows.map((r) => [r.key, r.count])).toEqual([['childSafety', 1], ['incidents', 1], ['otherReports', 2]])
    expect(waitingTotal({ reports: 3, childSafety: 1 })).toBe(3)
  })

  it('says how close the AI limit is in words, as one thing to look at', () => {
    const [close] = waitingRows({ aiLimit: 1, payments: 2 })
    expect(close).toMatchObject({ key: 'aiLimit', to: '/admin/ai-costs', count: 1 })
    expect(close.text).toMatch(/nearly used/)
    expect(close.urgent).toBeFalsy()
    const [reached] = waitingRows({ aiLimit: 2 })
    expect(reached).toMatchObject({ urgent: true, count: 1 })
    expect(reached.text).toMatch(/limit is reached/)
    expect(waitingTotal({ aiLimit: 2, payments: 2 })).toBe(3)
    expect(waitingRows({ aiLimit: 0 })).toEqual([])
  })

  it('knows a number that failed to load from a zero', () => {
    expect(waitingUnknown({ reports: 0 })).toBe(false)
    expect(waitingUnknown({ reports: null })).toBe(true)
    expect(waitingUnknown({})).toBe(false)
  })
})

describe('AdminNotificationBell', () => {
  it('shows the unread count when there are unread notifications', () => {
    notif.unreadCount = 120
    renderBell({ emailDrafts: 2 })
    const button = screen.getByRole('button')
    expect(button).toHaveAccessibleName('Notifications, 120 unread, 2 waiting on you')
    expect(button).toHaveTextContent('99+')
    expect(screen.queryByTestId('admin-bell-waiting-dot')).toBeNull()
  })

  it('shows a plain dot when nothing is unread but work is waiting', () => {
    renderBell({ emailDrafts: 1 })
    expect(screen.getByRole('button')).toHaveAccessibleName('Notifications, 1 waiting on you')
    expect(screen.getByTestId('admin-bell-waiting-dot')).toBeInTheDocument()
  })

  it('is a quiet bell when there is nothing at all', () => {
    renderBell({})
    expect(screen.getByRole('button')).toHaveAccessibleName('Notifications')
    expect(screen.getByRole('button')).toHaveTextContent('')
  })

  it('opens the centre', async () => {
    const user = userEvent.setup()
    renderBell({}, 'mobile')
    expect(screen.getByRole('button')).toHaveClass('tdv2m-iconbtn')
    await user.click(screen.getByRole('button'))
    expect(notif.setOpen).toHaveBeenCalledWith(true)
  })
})

describe('AdminWaitingList', () => {
  it('says so when nothing is waiting', () => {
    render(<MemoryRouter><AdminWaitingList badges={{}} /></MemoryRouter>)
    expect(screen.getByText('Nothing is waiting for you right now.')).toBeInTheDocument()
  })

  it('does not say nothing is waiting when a number could not be loaded', () => {
    render(<MemoryRouter><AdminWaitingList badges={{ payments: null }} /></MemoryRouter>)
    expect(screen.queryByText('Nothing is waiting for you right now.')).toBeNull()
    expect(screen.getByText(/could not be loaded/)).toBeInTheDocument()
  })

  it('uses the singular for one item', () => {
    render(<MemoryRouter><AdminWaitingList badges={{ emailDrafts: 1 }} /></MemoryRouter>)
    expect(screen.getByRole('button', { name: '1 email draft to approve' })).toBeInTheDocument()
  })
})
