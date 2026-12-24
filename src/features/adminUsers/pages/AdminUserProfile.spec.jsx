import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const h = vi.hoisted(() => ({
  person: {}, exists: true, offline: false, viewer: 'admin',
  setStatus: vi.fn(() => Promise.resolve()), setRole: vi.fn(() => Promise.resolve()), reset: vi.fn(() => Promise.resolve()),
  results: vi.fn(), logout: vi.fn(() => Promise.resolve()),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))
vi.mock('firebase/firestore', () => ({
  doc: () => ({}), collection: () => ({}), query: () => ({}), where: () => null, orderBy: () => null, limit: () => null,
  getDoc: () => Promise.resolve({ exists: () => h.exists, metadata: { fromCache: h.offline }, id: 'u1', data: () => ({ displayName: 'Chanda', role: 'learner', status: 'active', ...h.person }) }),
  getDocs: () => h.results(),
}))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' }, userProfile: { role: h.viewer }, logout: h.logout }) }))
vi.mock('../../../utils/adminUsersService', () => ({ adminSetUserStatus: h.setStatus, adminSetUserRole: h.setRole }))
vi.mock('../services/resetTwoStep', () => ({ resetTwoStepSignIn: h.reset }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => h.toast }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../components/UserRecordCard', () => ({ default: () => null }))
vi.mock('../components/TeacherActivityCard', () => ({ default: () => null }))

const { default: AdminUserProfile } = await import('./AdminUserProfile.jsx')

const open = (person = {}) => {
  h.person = person
  render(
    <MemoryRouter initialEntries={['/admin/users/u1']}>
      <Routes>
        <Route path="/admin/users/:userId" element={<AdminUserProfile />} />
        <Route path="/login" element={<p>Sign in page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}
const button = (name) => screen.findByRole('button', { name })
const answer = (name) => fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  h.exists = true
  h.offline = false
  h.viewer = 'admin'
  h.results.mockResolvedValue({ docs: [] })
})

describe('AdminUserProfile account actions', () => {
  it('asks before restoring, then says it is done', async () => {
    open({ status: 'deleted' })
    fireEvent.click(await button('Restore account'))
    expect(h.setStatus).not.toHaveBeenCalled()
    answer('Restore')
    await waitFor(() => expect(h.setStatus).toHaveBeenCalledWith({ uid: 'u1', status: 'active', reason: '' }))
    expect(await button('Suspend account')).toBeInTheDocument()
    expect(h.toast.success).toHaveBeenCalledWith("Chanda's account is restored.")
  })

  it('suspends with the reason, shows it at once, and names the paid plan in the question', async () => {
    open({ isPremium: true, subscriptionPlan: 'monthly', subscriptionExpiry: new Date('2099-01-26') })
    fireEvent.click(await button('Suspend account'))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('They have a paid plan (Monthly, ends 26 Jan 2099)')
    fireEvent.change(screen.getByPlaceholderText(/payment dispute/), { target: { value: 'Shared password' } })
    answer('Suspend')
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith('Chanda is suspended and signed out.'))
    expect(screen.getByText(/Shared password/)).toBeInTheDocument()
    expect(await button('Restore account')).toBeInTheDocument()
  })

  it('says when nothing was changed, without a code', async () => {
    h.setStatus.mockRejectedValueOnce(Object.assign(new Error('Sign in again. [403]'), { code: 'functions/permission-denied' }))
    open()
    fireEvent.click(await button('Suspend account'))
    answer('Suspend')
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Nothing was changed. Sign in again.'))
  })

  // A decline from before `status` was written leaves the account with none.
  it.each(['suspended', undefined])('says when a declined account is deleted and what Restore does (status %s)', async (status) => {
    open({ status, suspended: true, guardian: { consentStatus: 'denied' }, scheduledDeletionAt: new Date('2027-01-22T08:00:00Z') })
    expect(await screen.findByText(/It is due to be deleted after 22 Jan 2027/)).toBeInTheDocument()
    fireEvent.click(await button('Restore account'))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/puts their answer back to waiting/)
    answer('Restore')
    await waitFor(() => expect(h.setStatus).toHaveBeenCalledWith({ uid: 'u1', status: 'active', reason: '' }))
    await waitFor(() => expect(screen.queryByText(/due to be deleted/)).not.toBeInTheDocument())
    expect(screen.getByText('Waiting for an answer')).toBeInTheDocument()
  })

  it('says what an admin can do before making one', async () => {
    open({ role: 'teacher', email: 'c@x.zm' })
    fireEvent.click(await button('Admin'))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Make Chanda an admin?')
    expect(screen.getByRole('alertdialog')).toHaveTextContent("(c@x.zm) will be able to see every learner's details, change payments, and suspend or delete accounts")
    answer('Make admin')
    await waitFor(() => expect(h.setRole).toHaveBeenCalledWith({ uid: 'u1', role: 'admin' }))
    expect(h.toast.success).toHaveBeenCalledWith('Chanda is now an admin.')
  })

  it('does not offer Admin for an account marked under 18', async () => {
    open({ isMinor: true })
    expect(await button('Admin')).toBeDisabled()
    expect(await button('Teacher')).toBeEnabled()
  })

  it('leaves a super admin alone for an ordinary admin, and says why', async () => {
    open({ role: 'superAdmin' })
    expect(await screen.findByText('Only a super admin can change this account.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Suspend account' })).not.toBeInTheDocument()
    expect(screen.getByText('Super admin')).toBeInTheDocument()
  })
})

describe('AdminUserProfile two-step reset', () => {
  it('is for super admins, on another admin, with a reason', async () => {
    h.viewer = 'superAdmin'
    open({ role: 'admin' })
    fireEvent.click(await button('Reset two-step sign-in'))
    const reset = within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reset' })
    expect(reset).toBeDisabled()
    fireEvent.change(screen.getByPlaceholderText('e.g. lost their phone'), { target: { value: 'lost their phone' } })
    fireEvent.click(reset)
    await waitFor(() => expect(h.reset).toHaveBeenCalledWith({ uid: 'u1', reason: 'lost their phone' }))
    expect(h.toast.success).toHaveBeenCalled()
  })

  it('offers to sign in again when the sign-in is too old', async () => {
    h.viewer = 'superAdmin'
    h.reset.mockRejectedValueOnce({ code: 'functions/failed-precondition', details: { reason: 'requires-recent-login' } })
    open({ role: 'admin' })
    fireEvent.click(await button('Reset two-step sign-in'))
    fireEvent.change(screen.getByPlaceholderText('e.g. lost their phone'), { target: { value: 'lost their phone' } })
    answer('Reset')
    fireEvent.click(await button('Sign in again'))
    expect(await screen.findByText('Sign in page')).toBeInTheDocument()
    expect(h.logout).toHaveBeenCalled()
  })

  it('is not there for an ordinary admin or on a learner', async () => {
    open({ role: 'admin' })
    await button('Suspend account')
    expect(screen.queryByRole('button', { name: 'Reset two-step sign-in' })).not.toBeInTheDocument()
  })
})

describe('AdminUserProfile reads', () => {
  it('shows one plan line, never the stored flag of a plan that ended', async () => {
    open({ isPremium: true, subscriptionPlan: 'monthly', subscriptionExpiry: new Date('2025-12-17') })
    expect(await screen.findByText('Free (Monthly ended 17 Dec 2025)')).toBeInTheDocument()
    expect(screen.queryByText('Premium')).not.toBeInTheDocument()
  })

  it('leads to the results and to giving access', async () => {
    open()
    expect(await screen.findByRole('link', { name: 'Results and progress' })).toHaveAttribute('href', '/admin/learners/u1')
    expect(screen.getByRole('link', { name: 'Give access' })).toHaveAttribute('href', '/admin/payments?for=u1')
  })

  it('a failed read of the quizzes is not "no quizzes"', async () => {
    h.results.mockRejectedValueOnce(new Error('unavailable'))
    open()
    expect(await screen.findByText('Could not load the quizzes')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByText('No quizzes finished yet.')).toBeInTheDocument()
  })

  it('shows no empty quiz card for a teacher', async () => {
    open({ role: 'teacher' })
    await button('Suspend account')
    await waitFor(() => expect(screen.queryByText('Recent quizzes')).not.toBeInTheDocument())
  })

  it('has a way back when the account is gone, and does not say so when it could not look', async () => {
    h.exists = false
    open()
    expect(await screen.findByText('This account no longer exists')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See all users' })).toHaveAttribute('href', '/admin/users')
  })

  it('offline, says it could not load', async () => {
    h.exists = false
    h.offline = true
    open()
    expect(await screen.findByText('Could not load this person')).toBeInTheDocument()
  })
})
