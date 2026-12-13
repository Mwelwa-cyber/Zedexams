/**
 * The admin user list end to end against mocks: newest first, deleted hidden
 * by default, search and filters, CSV export, and the Suspend / Delete paths.
 * No real account is touched — adminSetUserStatus is a spy.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AdminUsersList from './AdminUsersList'

const at = (iso) => ({ toMillis: () => Date.parse(iso), toDate: () => new Date(iso) })

const h = vi.hoisted(() => ({
  users: [],
  setUsers: vi.fn(),
  setStatus: vi.fn(async () => {}),
  download: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  onlineIds: new Set(),
  onlineRows: [],
}))

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'me' } }) }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => h.toast }))
vi.mock('../../../utils/adminUsersService', () => ({ adminSetUserStatus: (...a) => h.setStatus(...a) }))
vi.mock('../../../utils/csvExport', () => ({ downloadCSV: (...a) => h.download(...a) }))
vi.mock('../../../hooks/useFirestore', () => ({ ADMIN_QUERY_LIMIT: 200 }))
vi.mock('../../../hooks/useAdminUsersPaged.js', () => ({
  useAdminUsersPaged: () => ({
    users: h.users, setUsers: h.setUsers, total: h.users.length, loading: false, loadingMore: false,
    error: null, done: true, loadMore: vi.fn(), loadAll: vi.fn(),
  }),
}))
vi.mock('../../../hooks/useOnlineNow', () => ({
  useOnlineNow: () => ({
    rows: h.onlineRows, onlineIds: h.onlineIds, loading: false, error: null, refreshedAt: Date.now(), refresh: vi.fn(),
  }),
}))

const TEACHERS = [
  { id: 'old', displayName: 'Martha Phiri', email: 'martha@example.com', role: 'teacher', createdAt: at('2026-09-25T08:00:00Z'), emailVerified: false },
  { id: 'gone', displayName: 'Mwelwa', email: 'mwelwa@example.com', role: 'teacher', status: 'deleted', createdAt: at('2026-07-14T08:00:00Z') },
  { id: 'new', displayName: 'Bright Mwita', email: 'bright@example.com', role: 'teacher', createdAt: at('2026-12-13T07:05:00Z'), school: 'Sanga Secondary' },
  { id: 'me', displayName: 'Mahenga', email: 'me@example.com', role: 'teacher', createdAt: at('2026-04-11T08:00:00Z') },
  { id: 'twin', displayName: 'Mahenga', email: 'other@example.com', role: 'teacher', createdAt: at('2026-04-11T09:00:00Z') },
]

function renderList(role = 'teacher') {
  return render(<MemoryRouter><AdminUsersList defaultRole={role} /></MemoryRouter>)
}
const rowNames = () => screen.getAllByTestId('user-row').map((r) => within(r).getAllByText(/./)[0].textContent)

describe('AdminUsersList', () => {
  beforeEach(() => {
    h.users = TEACHERS
    h.setStatus.mockReset().mockResolvedValue()
    h.download.mockReset()
    h.setUsers.mockReset()
    h.toast.error.mockReset()
    h.onlineIds = new Set()
    h.onlineRows = []
  })

  it('lists the newest sign-up first and leaves deleted accounts out by default', () => {
    renderList()
    const rows = screen.getAllByTestId('user-row')
    expect(rows).toHaveLength(4)
    expect(within(rows[0]).getByText('Bright Mwita')).toBeInTheDocument()
    expect(screen.queryByText('Mwelwa')).not.toBeInTheDocument()
  })

  it('shows deleted accounts, struck through and without actions, when asked', () => {
    renderList()
    fireEvent.change(screen.getByDisplayValue('Active and suspended'), { target: { value: 'deleted' } })
    const [row] = screen.getAllByTestId('user-row')
    expect(within(row).getByText('Mwelwa')).toBeInTheDocument()
    expect(within(row).getByText('Deleted')).toBeInTheDocument()
    expect(within(row).queryByText('Suspend')).not.toBeInTheDocument()
    expect(within(row).queryByText('Delete')).not.toBeInTheDocument()
    expect(row.className).toContain('opacity-60')
  })

  it('keeps every row on the same fixed column grid as the heading', () => {
    renderList()
    fireEvent.change(screen.getByDisplayValue('Active and suspended'), { target: { value: 'all' } })
    const grids = screen.getAllByTestId('user-row').map((r) => r.className.match(/md:grid-cols-\[[^\]]+\]/)[0])
    expect(new Set(grids).size).toBe(1)
    expect(grids[0]).not.toContain('auto')
  })

  it('never lets the name column collapse: it has a minimum width and the table scrolls sideways', () => {
    // Beside the admin sidebar the page is often narrower than the five fixed
    // columns plus a flexible name column need. With `minmax(0,1fr)` the name
    // column then shrank to a single letter and the names were unreadable.
    renderList()
    const [row] = screen.getAllByTestId('user-row')
    const template = row.className.match(/md:grid-cols-\[([^\]]+)\]/)[1]
    const nameColumn = template.split('_')[0]
    expect(nameColumn).not.toBe('minmax(0,1fr)')
    expect(nameColumn).toMatch(/^minmax\(\d+(\.\d+)?rem,1fr\)$/)
    // The scroll container holds both the heading and the rows.
    const scroller = row.closest('.overflow-x-auto')
    expect(scroller).not.toBeNull()
    expect(scroller).toContainElement(screen.getByText('Actions'))
    expect(scroller.firstElementChild.className).toMatch(/md:min-w-\[\d+rem\]/)
  })

  it('moves "unverified" under the email instead of stacking a second badge', () => {
    renderList()
    const row = screen.getAllByTestId('user-row').find((r) => within(r).queryByText('Martha Phiri'))
    expect(within(row).getByText('Email not verified')).toBeInTheDocument()
    expect(within(row).getByText('Active')).toBeInTheDocument()
  })

  it('marks two accounts with the same name', () => {
    renderList()
    expect(screen.getAllByText('Same name as another account')).toHaveLength(2)
  })

  it('searches by name, email and school, and filters by email status', async () => {
    renderList()
    fireEvent.change(screen.getByPlaceholderText('Search by name, email, or school'), { target: { value: 'sanga' } })
    await waitFor(() => expect(screen.getAllByTestId('user-row')).toHaveLength(1))
    expect(screen.getByText('Bright Mwita')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('Search by name, email, or school'), { target: { value: '' } })
    fireEvent.change(screen.getByDisplayValue('Any email status'), { target: { value: 'unverified' } })
    await waitFor(() => expect(screen.getAllByTestId('user-row')).toHaveLength(1))
    expect(screen.getByText('Martha Phiri')).toBeInTheDocument()
  })

  it('exports what is on screen with readable dates and a named file', () => {
    renderList()
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }))
    expect(h.download).toHaveBeenCalledTimes(1)
    const [filename, rows] = h.download.mock.calls[0]
    expect(filename).toMatch(/^zedexams-teachers-\d{4}-\d{2}-\d{2}\.csv$/)
    expect(rows).toHaveLength(4)
    expect(rows[0]).toMatchObject({ name: 'Bright Mwita', joined: '2026-12-13T07:05:00.000Z' })
  })

  it('suspends only after the confirm, with the reason typed', async () => {
    renderList()
    const row = screen.getAllByTestId('user-row').find((r) => within(r).queryByText('Bright Mwita'))
    fireEvent.click(within(row).getByText('Suspend'))
    expect(h.setStatus).not.toHaveBeenCalled()
    fireEvent.change(screen.getByPlaceholderText('e.g. payment dispute, abuse report'), { target: { value: 'test' } })
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Suspend' }))
    await waitFor(() => expect(h.setStatus).toHaveBeenCalledWith({ uid: 'new', status: 'suspended', reason: 'test' }))
  })

  it('soft-deletes only after the confirm, and Cancel does nothing', async () => {
    renderList()
    const row = () => screen.getAllByTestId('user-row').find((r) => within(r).queryByText('Martha Phiri'))
    fireEvent.click(within(row()).getByText('Delete'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(h.setStatus).not.toHaveBeenCalled()
    fireEvent.click(within(row()).getByText('Delete'))
    fireEvent.click(screen.getByRole('button', { name: 'Soft delete' }))
    await waitFor(() => expect(h.setStatus).toHaveBeenCalledWith({ uid: 'old', status: 'deleted', reason: 'soft delete by admin' }))
  })

  it('offers no Suspend or Delete on your own account', () => {
    renderList()
    const row = screen.getAllByTestId('user-row').find((r) => within(r).queryByText('(you)'))
    expect(within(row).queryByText('Suspend')).not.toBeInTheDocument()
    expect(within(row).getByText('Open')).toBeInTheDocument()
  })

  it('shows an error and keeps the row when the server refuses', async () => {
    h.setStatus.mockRejectedValueOnce(new Error('permission-denied'))
    renderList()
    const row = screen.getAllByTestId('user-row').find((r) => within(r).queryByText('Bright Mwita'))
    fireEvent.click(within(row).getByText('Delete'))
    fireEvent.click(screen.getByRole('button', { name: 'Soft delete' }))
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith(expect.stringContaining('permission-denied')))
    expect(h.setUsers).not.toHaveBeenCalled()
  })

  it('marks who is online and can show only them', () => {
    h.onlineIds = new Set(['old'])
    h.onlineRows = [{ uid: 'old', name: 'Martha Phiri', email: '', role: 'teacher', group: 'teacher', lastActiveAt: Date.now() }]
    renderList()
    expect(screen.getByTestId('online-now-headline')).toHaveTextContent('1 teacher online now')
    expect(screen.getAllByLabelText('Online now')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Show only online' }))
    expect(screen.getAllByTestId('user-row')).toHaveLength(1)
    expect(within(screen.getByTestId('user-row')).getByText('Martha Phiri')).toBeInTheDocument()
  })

  it('says plainly when nobody is online', () => {
    renderList()
    expect(screen.getByTestId('online-now-headline')).toHaveTextContent('No teachers online right now')
  })
})
