import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const h = vi.hoisted(() => ({ rows: [], fail: false, add: vi.fn(async () => {}), update: vi.fn(async () => {}) }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
const guard = vi.hoisted(() => ({}))
vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin' } }) }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../../shared/components/LeaveGuard', () => ({ default: (p) => { Object.assign(guard, p); return null } }))
vi.mock('firebase/firestore', () => ({
  collection: () => ({}), query: () => ({}), orderBy: () => null, serverTimestamp: () => 'now',
  doc: (_db, _c, id) => id, deleteDoc: vi.fn(), addDoc: h.add, updateDoc: h.update,
  getDocs: async () => {
    if (h.fail) throw new Error('offline')
    return { docs: h.rows.map((r) => ({ id: r.id, data: () => r })) }
  },
}))
import AnnouncementsAdmin from './AnnouncementsAdmin'

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const dialog = () => within(screen.getByRole('alertdialog'))
beforeEach(() => { vi.clearAllMocks(); h.rows = []; h.fail = false })

describe('AnnouncementsAdmin', () => {
  it('shows the real bar and who sees it before anything goes live', async () => {
    render(<AnnouncementsAdmin />)
    await screen.findByText('No announcements yet.')
    type('Title', 'Holiday times')
    expect(guard.when).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save and show' }))
    expect(h.add).not.toHaveBeenCalled()
    expect(screen.getByTestId('announcement-preview')).toHaveTextContent('Holiday times')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('including visitors who are not signed in')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('once in their notifications')
    fireEvent.change(dialog().getByLabelText(/Last day to show it/), { target: { value: '2027-01-08' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Show it' }))
    await waitFor(() => expect(h.add).toHaveBeenCalled())
    expect(h.add.mock.calls[0][1]).toMatchObject({ title: 'Holiday times', active: true, showUntil: '2027-01-08' })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Saved. People can see it now.'))
    await waitFor(() => expect(guard.when).toBe(false))
  })

  it('one past its last day can still be stopped, for old phone apps that show it', async () => {
    h.rows = [{ id: 'a', title: 'Old one', active: true, showUntil: '2020-01-01' }]
    render(<AnnouncementsAdmin />)
    expect(await screen.findByText('Ended')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Stop showing' }))
    await waitFor(() => expect(h.update).toHaveBeenCalledWith('a', { active: false }))
  })

  it('asks before an old one is shown again', async () => {
    h.rows = [{ id: 'a', title: 'Old one', active: false, showUntil: '2020-01-01', notificationsFannedOut: true }]
    render(<AnnouncementsAdmin />)
    expect(await screen.findByText('Not showing')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    expect(h.update).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog')).not.toHaveTextContent('notifications')
    fireEvent.click(dialog().getByRole('button', { name: 'Show it' }))
    await waitFor(() => expect(h.update).toHaveBeenCalledWith('a', { active: true, showUntil: null }))
  })

  it('Edit names what is being edited, and does not throw away typed words', async () => {
    h.rows = [{ id: 'a', title: 'First', active: false }, { id: 'b', title: 'Second', active: false }]
    render(<AnnouncementsAdmin />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Edit' }))[0])
    expect(screen.getByText('Editing: First')).toBeInTheDocument()
    type('Title', 'First, changed')
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[1])
    fireEvent.click(dialog().getByRole('button', { name: 'Stay here' }))
    expect(screen.getByLabelText('Title')).toHaveValue('First, changed')
  })

  it('a failed load is not "no announcements"', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    h.fail = true
    render(<AnnouncementsAdmin />)
    expect(await screen.findByText('Could not load the announcements')).toBeInTheDocument()
    expect(screen.queryByText('No announcements yet.')).toBeNull()
  })
})
