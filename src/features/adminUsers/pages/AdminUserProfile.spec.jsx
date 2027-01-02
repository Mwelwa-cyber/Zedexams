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
vi.mock('../components/GiftDialog', () => ({
  default: ({ person, onGiven }) => (
    <button type="button" onClick={() => onGiven({ tool: 'scheme_of_work', count: 3, gifts: { left: { scheme_of_work: 3 } } })}>{`Window for ${person.id}`}</button>
  ),
}))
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

  it('gives papers to a teacher and shows them on the page at once', async () => {
    open({ role: 'teacher' })
    fireEvent.click(await button('Gift papers'))
    fireEvent.click(await button('Window for u1'))
    expect(h.toast.success).toHaveBeenCalledWith('Chanda has 3 schemes of work more. They see it the next time they open ZedExams.')
    expect(screen.getByText('3 schemes of work')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Window for u1' })).toBeNull()
  })

  it.each([{ role: 'learner' }, { role: 'teacher', status: 'suspended' }, { role: 'admin' }])('offers no gift to %o', async (person) => {
    open(person)
    await screen.findByText('Change this account')
    expect(screen.queryByRole('button', { name: 'Gift papers' })).toBeNull()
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

  it('says what an admin can do before a super admin makes one', async () => {
    h.viewer = 'superAdmin'
    open({ role: 'teacher', email: 'c@x.zm' })
    fireEvent.click(await button('Admin'))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Make Chanda an admin?')
    expect(screen.getByRole('alertdialog')).toHaveTextContent("(c@x.zm) will be able to see every learner's details, change payments, and suspend or delete accounts")
    answer('Make admin')
    await waitFor(() => expect(h.setRole).toHaveBeenCalledWith({ uid: 'u1', role: 'admin' }))
    expect(h.toast.success).toHaveBeenCalledWith('Chanda is now an admin.')
  })

  it('does not offer Admin to an ordinary admin, and says who can give it', async () => {
    open({ role: 'teacher' })
    expect(await button('Learner')).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Admin' })).not.toBeInTheDocument()
    expect(screen.getByText('Only a super admin can make somebody an admin.')).toBeInTheDocument()
    expect(await button('Suspend account')).toBeEnabled()
  })

  it('does not offer Admin for an account marked under 18', async () => {
    h.viewer = 'superAdmin'
    open({ isMinor: true })
    expect(await button('Admin')).toBeDisabled()
    expect(await button('Teacher')).toBeEnabled()
  })

  it('does not offer Admin for a learner whose age was never given', async () => {
    h.viewer = 'superAdmin'
    open({ role: 'learner', isMinor: undefined })
    expect(await button('Admin')).toBeDisabled()
    expect(screen.getByText(/we do not know their age\. If they are a grown-up, make them a teacher first\./)).toBeInTheDocument()
  })

  it('says that Admin takes super admin away from a super admin', async () => {
    h.viewer = 'superAdmin'
    open({ role: 'superAdmin' })
    fireEvent.click(await button('Admin'))
    const asked = screen.getByRole('alertdialog')
    expect(asked).toHaveTextContent('Take super admin away from Chanda?')
    expect(asked).toHaveTextContent('They stay an admin, but can no longer add or remove admins')
    expect(asked).toHaveTextContent('This cannot be undone from this page.')
    expect(asked).not.toHaveTextContent('will be able to see')
    answer('Take it away')
    await waitFor(() => expect(h.setRole).toHaveBeenCalledWith({ uid: 'u1', role: 'admin' }))
  })

  it.each([['admin', 'Admin'], ['superAdmin', 'Super admin']])('leaves an account with the role %s alone for an ordinary admin, and says who can change it', async (role, label) => {
    open({ role })
    expect(await screen.findByText(/This person is an admin\. Only a super admin can suspend or delete the account/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Suspend account|Delete account|Learner|Teacher/ })).not.toBeInTheDocument()
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('lets a super admin suspend an admin and take the role away', async () => {
    h.viewer = 'superAdmin'
    open({ role: 'admin' })
    expect(await button('Suspend account')).toBeEnabled()
    fireEvent.click(await button('Teacher'))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Chanda will no longer be an admin.')
    answer('Make teacher')
    await waitFor(() => expect(h.setRole).toHaveBeenCalledWith({ uid: 'u1', role: 'teacher' }))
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

  it('is not there for an ordinary admin', async () => {
    open({ role: 'admin' })
    await screen.findByText(/This person is an admin/)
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
