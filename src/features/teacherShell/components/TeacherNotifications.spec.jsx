import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

let feed
let reminders
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 't1' }, isAdmin: false }),
}))
vi.mock('../../../contexts/NotificationContext', () => ({ useNotifications: () => feed }))
vi.mock('../../../hooks/useTeacherReminders', () => ({ default: () => reminders }))

import TeacherNotifications from './TeacherNotifications'

const draw = () => render(<MemoryRouter><TeacherNotifications /></MemoryRouter>)

beforeEach(() => {
  feed = {
    open: true, setOpen: vi.fn(), notifications: [], unreadCount: 0, loading: false, feedError: null,
    hasMore: false, loadMore: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn(), remove: vi.fn(), removeAll: vi.fn(),
  }
  reminders = { reminders: [], status: 'ready', retry: vi.fn() }
})

describe('TeacherNotifications', () => {
  it('draws nothing until a bell opens it', () => {
    feed.open = false
    draw()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is one panel: the reminders above the notifications, in the workspace colours', () => {
    reminders.reminders = [{ id: 'r', title: 'Make matching notes', body: 'For your plan', cta: 'Open', to: '/teacher/library' }]
    draw()
    const panel = screen.getByRole('dialog', { name: 'Notifications' })
    expect(panel).toHaveClass('studio-theme')
    expect(screen.getByRole('region', { name: 'Reminders' })).toHaveTextContent('Make matching notes')
    expect(screen.getByText(/News about your plan/)).toBeInTheDocument()
  })

  it('says nothing about reminders while they load, and offers another go when they fail', async () => {
    reminders.status = 'loading'
    const { unmount } = draw()
    expect(screen.queryByRole('region', { name: 'Reminders' })).toBeNull()
    unmount()
    reminders.status = 'error'
    draw()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(reminders.retry).toHaveBeenCalled()
  })
})
