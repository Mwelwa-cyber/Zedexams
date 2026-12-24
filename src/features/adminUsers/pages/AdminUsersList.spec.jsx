/**
 * The admin user list end to end against mocks: newest first, deleted hidden
 * by default, search and filters, CSV export, and the Suspend / Delete paths.
 * No real account is touched — adminSetUserStatus is a spy.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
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
  signIns: {},
  signInError: null,
  viewer: 'admin',
  paged: {},
  loadAll: vi.fn(),
  reload: vi.fn(),
  findEmail: vi.fn(async () => null),
}))

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'me' }, userProfile: { role: h.viewer } }) }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => h.toast }))
vi.mock('../../../utils/adminUsersService', () => ({ adminSetUserStatus: (...a) => h.setStatus(...a) }))
vi.mock('../../../utils/csvExport', () => ({ downloadCSV: (...a) => h.download(...a) }))
vi.mock('../../../hooks/useFirestore', () => ({ ADMIN_QUERY_LIMIT: 200 }))
vi.mock('../../../hooks/useAdminUsersPaged.js', () => ({
  ADMIN_USERS_LOAD_ALL_CAP: 5000,
  useAdminUsersPaged: () => ({
    users: h.users, setUsers: h.setUsers, total: h.users.length, loading: false, loadingMore: false,
    error: null, done: true, loadMore: vi.fn(), loadAll: h.loadAll, reload: h.reload, ...h.paged,
  }),
}))
vi.mock('../../../hooks/firestore/adminData.js', () => ({ findUserByEmail: (...a) => h.findEmail(...a) }))
vi.mock('../hooks/useUserSignIns', () => ({
  useUserSignIns: () => ({ signIns: h.signIns, loading: false, error: h.signInError }),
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

let address = ''
function Address() { address = useLocation().search; return null }
function renderList(role = 'teacher', at = '/') {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Address />
      <Routes><Route path="*" element={<AdminUsersList defaultRole={role} />} /></Routes>
    </MemoryRouter>,
  )
}
const rowOf = (name) => screen.getAllByTestId('user-row').find((r) => within(r).queryByText(name))
const choose = (name, item) => {
  fireEvent.click(within(rowOf(name)).getByRole('button', { name: `More for ${name}` }))
  fireEvent.click(screen.getByRole('menuitem', { name: item }))
}
const answer = (name) => fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }))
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
    h.signIns = {}
    h.signInError = null
    h.viewer = 'admin'
    h.paged = {}
    h.loadAll.mockReset()
    h.findEmail.mockReset().mockResolvedValue(null)
    h.toast.success.mockReset()
  })

  it('lists the newest sign-up first and leaves deleted accounts out by default', () => {
    renderList()
    const rows = screen.getAllByTestId('user-row')
    expect(rows).toHaveLength(4)
    expect(within(rows[0]).getByText('Bright Mwita')).toBeInTheDocument()
    expect(screen.queryByText('Mwelwa')).not.toBeInTheDocument()
  })

  it('shows deleted accounts, struck through, with Restore as the only change, when asked', () => {
    renderList()
    fireEvent.change(screen.getByDisplayValue('Active and suspended'), { target: { value: 'deleted' } })
    const [row] = screen.getAllByTestId('user-row')
    expect(within(row).getByText('Mwelwa')).toBeInTheDocument()
    expect(within(row).getByText('Deleted')).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: /^More for/ })).not.toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Restore' })).toBeInTheDocument()
    expect(row.className).toContain('opacity-60')
  })

  it('puts the heading and every row on the same named columns, one cell each', () => {
    renderList()
    fireEvent.change(screen.getByDisplayValue('Active and suspended'), { target: { value: 'all' } })
    const cols = (el) => [...el.children].map((c) => c.getAttribute('data-col'))
    const head = screen.getByTestId('user-list-head')
    expect(head.className).toContain('admin-users-head')
    expect(cols(head)).toEqual(['user', 'role', 'grade', 'status', 'joined', 'signin', 'actions'])
    // "User" and "Role" are two headings, not one run-together "USEROLE".
    expect(within(head).getByText('User')).not.toBe(within(head).getByText('Role'))
    for (const row of screen.getAllByTestId('user-row')) {
      expect(row.className).toContain('admin-users-row')
      expect(cols(row)).toEqual(['user', 'role', 'grade', 'status', 'joined', 'signin', 'actions'])
    }
  })

  it('sizes the columns by the list width, never by a viewport breakpoint', () => {
    const { container } = renderList()
    expect(container.querySelector('.admin-users-table')).not.toBeNull()
    // A `md:` grid is what let the sidebar squeeze names down to one letter.
    expect(container.innerHTML).not.toMatch(/md:grid-cols-/)
  })

  it('moves "unverified" under the email instead of stacking a second badge', () => {
    renderList()
    const row = screen.getAllByTestId('user-row').find((r) => within(r).queryByText('Martha Phiri'))
    const badge = within(row).getByText('Email not verified')
    // Its own badge that never truncates — a truncated line showed a stray "E".
    expect(badge.className).toContain('whitespace-nowrap')
    expect(badge.className).not.toContain('truncate')
    expect(badge.parentElement.className).not.toContain('truncate')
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

  it('suspends only after the question, with the reason typed, and says it is done', async () => {
    renderList()
    choose('Bright Mwita', 'Suspend')
    expect(h.setStatus).not.toHaveBeenCalled()
    fireEvent.change(screen.getByPlaceholderText('e.g. payment dispute, abuse report'), { target: { value: 'test' } })
    answer('Suspend')
    await waitFor(() => expect(h.setStatus).toHaveBeenCalledWith({ uid: 'new', status: 'suspended', reason: 'test' }))
    expect(h.toast.success).toHaveBeenCalledWith('Bright Mwita is suspended and signed out.')
  })

  it('deletes only after the question, and Cancel does nothing', async () => {
    renderList()
    choose('Martha Phiri', 'Delete')
    answer('Cancel')
    expect(h.setStatus).not.toHaveBeenCalled()
    choose('Martha Phiri', 'Delete')
    answer('Delete account')
    await waitFor(() => expect(h.setStatus).toHaveBeenCalledWith({ uid: 'old', status: 'deleted', reason: 'soft delete by admin' }))
  })

  it('leaves a super admin alone for an ordinary admin', () => {
    h.users = [{ id: 'boss', displayName: 'Mutale Banda', role: 'superAdmin', createdAt: at('2026-01-01T08:00:00Z') }]
    renderList('admin')
    expect(screen.queryByRole('button', { name: /^More for/ })).not.toBeInTheDocument()
    expect(screen.getByText('Super admin')).toBeInTheDocument()
  })

  it('leaves another admin alone for an ordinary admin, and not for a super admin', () => {
    h.users = [{ id: 'colleague', displayName: 'Joseph Phiri', role: 'admin', createdAt: at('2026-01-01T08:00:00Z') }]
    const { unmount } = renderList('admin')
    expect(screen.queryByRole('button', { name: /^More for/ })).not.toBeInTheDocument()
    unmount()
    h.viewer = 'superAdmin'
    renderList('admin')
    expect(screen.getByRole('button', { name: 'More for Joseph Phiri' })).toBeInTheDocument()
  })

  it('offers no Suspend or Delete on your own account', () => {
    renderList()
    const row = screen.getAllByTestId('user-row').find((r) => within(r).queryByText('(you)'))
    expect(within(row).queryByRole('button', { name: /^More for/ })).not.toBeInTheDocument()
    expect(within(row).getByText('Open')).toBeInTheDocument()
  })

  it('shows an error and keeps the row when the server refuses', async () => {
    h.setStatus.mockRejectedValueOnce(new Error('permission-denied'))
    renderList()
    choose('Bright Mwita', 'Delete')
    answer('Delete account')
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

  it('shows when each user last signed in, and when the app was used after that', () => {
    const today = new Date(); today.setHours(9, 5, 0, 0)
    h.signIns = {
      new: { lastSignInAt: today.getTime(), lastActiveAt: today.getTime() },
      old: { lastSignInAt: Date.parse('2026-11-02T08:00:00Z'), lastActiveAt: today.getTime() },
      me: { lastSignInAt: null, lastActiveAt: null },
      twin: { lastSignInAt: null, lastActiveAt: null, missing: true },
    }
    renderList()
    expect(within(screen.getByTestId('user-list-head')).getByText('Last signed in')).toBeInTheDocument()
    const rowOf = (name) => screen.getAllByTestId('user-row').find((r) => within(r).queryByText(name))
    const cell = (row) => row.querySelector('[data-col="signin"]')
    expect(cell(rowOf('Bright Mwita')).textContent).toContain('Today, 09:05')
    expect(cell(rowOf('Bright Mwita')).textContent).not.toContain('Used')
    expect(cell(rowOf('Martha Phiri')).textContent).toContain('02 Nov 2026')
    expect(cell(rowOf('Martha Phiri')).textContent).toContain('Used today, 09:05')
    const mahengas = screen.getAllByTestId('user-row').filter((r) => within(r).queryByText('Mahenga'))
    expect(mahengas.map((r) => cell(r).textContent).sort()).toEqual(['Last signed in: Never', 'Last signed in: No account'])
  })

  it('can sort by the most recent sign-in', () => {
    h.signIns = {
      old: { lastSignInAt: Date.parse('2026-12-14T08:00:00Z'), lastActiveAt: null },
      twin: { lastSignInAt: Date.parse('2026-12-01T08:00:00Z'), lastActiveAt: null },
    }
    renderList()
    fireEvent.change(screen.getByLabelText('Sort users'), { target: { value: 'signin' } })
    const names = screen.getAllByTestId('user-row').map((r) => r.querySelector('[data-col="user"] .truncate').textContent)
    expect(names.slice(0, 2)).toEqual(['Martha Phiri', 'Mahenga'])
    expect(names[2]).toBe('Bright Mwita')
  })

  it('adds the sign-in times to the CSV', () => {
    h.signIns = { new: { lastSignInAt: Date.parse('2026-12-14T08:00:00Z'), lastActiveAt: null } }
    renderList()
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }))
    const rows = h.download.mock.calls[0][1]
    expect(rows.find((r) => r.id === 'new').lastSignedIn).toBe('2026-12-14T08:00:00.000Z')
  })

  it('says so when sign-in times could not load, and still lists everyone', () => {
    h.signInError = 'internal'
    renderList()
    expect(screen.getByText(/Could not load sign-in times/)).toBeInTheDocument()
    expect(screen.getAllByTestId('user-row')).toHaveLength(4)
  })

  it('keeps the search and filters in the address, and opens with them', async () => {
    renderList('all', '/?q=martha&verified=unverified')
    expect(screen.getAllByTestId('user-row')).toHaveLength(1)
    expect(screen.getByLabelText('Search people')).toHaveValue('martha')
    fireEvent.change(screen.getByLabelText('Search people'), { target: { value: 'bright' } })
    fireEvent.change(screen.getByLabelText('Email status'), { target: { value: 'all' } })
    await waitFor(() => expect(address).toBe('?q=bright'))
    expect(screen.getByText('Bright Mwita')).toBeInTheDocument()
  })

  it('looks through everybody before it says nobody', async () => {
    h.paged = { done: false, total: 4000 }
    renderList('teacher', '/?q=zulu')
    expect(h.loadAll).toHaveBeenCalled()
    expect(screen.getByText('Looking through all 4000 accounts…')).toBeInTheDocument()
    expect(screen.queryByText(/Nobody matches/)).not.toBeInTheDocument()
  })

  it('says when the match is a deleted account, and shows it', async () => {
    renderList('teacher', '/?q=mwelwa')
    fireEvent.click(await screen.findByRole('button', { name: 'Show it' }))
    expect(await screen.findByTestId('user-row')).toHaveTextContent('Mwelwa')
  })

  it('looks a whole email address up directly', async () => {
    h.findEmail.mockResolvedValue({ id: 'x9', displayName: 'Amos Zulu', role: 'learner' })
    renderList('teacher', '/?q=amos@example.com')
    expect(await screen.findByRole('link', { name: 'Amos Zulu' })).toHaveAttribute('href', '/admin/users/x9')
    expect(h.findEmail).toHaveBeenCalledWith('amos@example.com')
  })

  it('shows fifty at a time and keeps how far down you were', async () => {
    h.users = Array.from({ length: 60 }, (_, i) => ({ id: `u${i}`, displayName: `Teacher ${i}`, role: 'teacher' }))
    renderList()
    expect(screen.getAllByTestId('user-row')).toHaveLength(50)
    fireEvent.click(screen.getByRole('button', { name: /Show 10 more/ }))
    expect(screen.getAllByTestId('user-row')).toHaveLength(60)
    expect(address).toBe('?show=100')
  })

  it('a list that could not load is not an empty list', () => {
    h.users = []
    h.paged = { error: 'Could not load users.', done: false }
    renderList()
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(h.reload).toHaveBeenCalled()
    expect(screen.queryByText(/Nobody matches/)).not.toBeInTheDocument()
  })
})
