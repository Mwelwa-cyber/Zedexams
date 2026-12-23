import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const h = vi.hoisted(() => ({ status: 'active', extra: {}, setStatus: vi.fn(() => Promise.resolve()) }))
vi.mock('firebase/firestore', () => ({
  doc: () => ({}), collection: () => ({}), query: () => ({}), where: () => null, orderBy: () => null, limit: () => null,
  getDoc: () => Promise.resolve({ exists: () => true, id: 'u1', data: () => ({ displayName: 'Chanda', role: 'learner', status: h.status, ...h.extra }) }),
  getDocs: () => Promise.resolve({ docs: [] }),
}))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../utils/adminUsersService', () => ({ adminSetUserStatus: h.setStatus, adminSetUserRole: vi.fn() }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ error: vi.fn() }) }))
vi.mock('../components/UserRecordCard', () => ({ default: () => null }))
vi.mock('../components/TeacherActivityCard', () => ({ default: () => null }))

const { default: AdminUserProfile } = await import('./AdminUserProfile.jsx')

const open = (status, extra = {}) => {
  h.status = status
  h.extra = extra
  render(<MemoryRouter initialEntries={['/admin/users/u1']}><Routes><Route path="/admin/users/:userId" element={<AdminUserProfile />} /></Routes></MemoryRouter>)
}
beforeEach(() => h.setStatus.mockClear())

describe('AdminUserProfile status buttons', () => {
  it('restores a soft-deleted account directly, with no suspension on the way', async () => {
    open('deleted')
    fireEvent.click(await screen.findByRole('button', { name: 'Restore account' }))
    await waitFor(() => expect(h.setStatus).toHaveBeenCalledWith({ uid: 'u1', status: 'active', reason: '' }))
    expect(await screen.findByRole('button', { name: 'Suspend account' })).toBeInTheDocument()
  })

  it('offers Suspend only for an active account', async () => {
    open('suspended')
    await screen.findByRole('button', { name: 'Restore account' })
    expect(screen.queryByRole('button', { name: 'Suspend account' })).not.toBeInTheDocument()
  })

  // A decline from before `status` was written leaves the account with none.
  it.each(['suspended', undefined])('says when a declined account is deleted and offers Restore (status %s)', async (status) => {
    open(status, { suspended: true, scheduledDeletionAt: new Date('2027-01-22T08:00:00Z') })
    expect(await screen.findByText(/It is due to be deleted after 22 Jan 2027/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restore account' }))
    await waitFor(() => expect(h.setStatus).toHaveBeenCalledWith({ uid: 'u1', status: 'active', reason: '' }))
    await waitFor(() => expect(screen.queryByText(/due to be deleted/)).not.toBeInTheDocument())
  })
})
