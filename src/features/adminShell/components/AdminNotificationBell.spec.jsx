/**
 * The admin bell on its own: what the number means, what the dot means, and
 * the "Waiting on you" rows. AdminLayout.spec.jsx covers it inside the shell.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import AdminNotificationBell, { AdminWaitingList, waitingRows, waitingTotal } from './AdminNotificationBell'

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
  it('keeps only what has something waiting, in menu order', () => {
    const rows = waitingRows({ payments: 1, emailDrafts: 3, agents: 0, feedback: 2 })
    expect(rows.map((r) => r.key)).toEqual(['emailDrafts', 'feedback', 'payments'])
    expect(waitingTotal({ payments: 1, emailDrafts: 3, feedback: 2 })).toBe(6)
    expect(waitingRows(undefined)).toEqual([])
    // Problem and child safety reports have their own row, above suggestions.
    expect(waitingRows({ feedback: 1, reports: 2 }).map((r) => [r.key, r.to])).toEqual([
      ['reports', '/admin/reports'],
      ['feedback', '/admin/feedback'],
    ])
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
    renderBell({ agents: 1 })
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

  it('uses the singular for one item', () => {
    render(<MemoryRouter><AdminWaitingList badges={{ emailDrafts: 1 }} /></MemoryRouter>)
    expect(screen.getByRole('button', { name: '1 email draft to approve' })).toBeInTheDocument()
  })
})
