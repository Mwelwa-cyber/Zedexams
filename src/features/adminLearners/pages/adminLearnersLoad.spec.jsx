/**
 * The learners list and one learner's profile must not state as fact what
 * they failed to read ("No tests"), nor call a lapsed plan Premium.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const past = { toDate: () => new Date('2020-01-01') }
const LAPSED = {
  id: 'l1', role: 'learner', displayName: 'Chanda Mwale', grade: '7',
  isPremium: true, premium: true, subscriptionExpiry: past,
}
const getResultsInWindow = vi.fn()
const getLearnerResultsForAdmin = vi.fn()

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../hooks/useFirestore', () => {
  const api = { getResultsInWindow: (...a) => getResultsInWindow(...a) }
  return { useFirestore: () => api, ADMIN_QUERY_LIMIT: 200 }
})
vi.mock('../../../hooks/useAdminUsersPaged.js', () => ({
  useAdminUsersPaged: () => ({
    users: [LAPSED], total: 1, loading: false, loadingMore: false, error: null, done: true,
    loadMore: () => {}, loadAll: () => {},
  }),
}))
vi.mock('../../../hooks/useOnlineNow', () => ({ useOnlineNow: () => ({ rows: [], onlineIds: new Set(), refresh: () => {} }) }))
vi.mock('../../../components/ui/AdminOnlineNow', () => ({ default: () => null }))
vi.mock('../../../hooks/firestore/adminData.js', () => ({
  getLearnerResultsForAdmin: (...a) => getLearnerResultsForAdmin(...a),
  getLearnerDailyAttemptsForAdmin: () => Promise.resolve([]),
  getLearnerGameScoresForAdmin: () => Promise.resolve([]),
  getLearnerNoteProgressForAdmin: () => Promise.resolve([]),
}))
vi.mock('../../adminUsers/index.js', () => ({ UserRecordCard: () => null }))
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal()),
  doc: () => ({}),
  getDoc: () => Promise.resolve({ exists: () => true, id: 'l1', data: () => LAPSED }),
}))

import AdminLearners from './AdminLearners'
import AdminLearnerProfile from './AdminLearnerProfile'

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

function renderProfile() {
  return render(
    <MemoryRouter initialEntries={['/admin/learners/l1']}>
      <Routes><Route path="/admin/learners/:learnerId" element={<AdminLearnerProfile />} /></Routes>
    </MemoryRouter>,
  )
}

describe('AdminLearners', () => {
  it('reports results it could not load, and recovers on Try again', async () => {
    getResultsInWindow.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([])
    render(<MemoryRouter><AdminLearners /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load test results')
    expect(screen.queryByText('No tests in 90 days')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No tests in 90 days')).toBeInTheDocument()
  })

  it('shows a lapsed plan as Free', async () => {
    getResultsInWindow.mockResolvedValue([])
    render(<MemoryRouter><AdminLearners /></MemoryRouter>)
    await screen.findByText('Chanda Mwale')
    expect(screen.queryByText('⭐ Premium')).not.toBeInTheDocument()
  })
})

describe('AdminLearnerProfile', () => {
  it('does not call a failed read "no tests", and recovers on Try again', async () => {
    getLearnerResultsForAdmin.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([])
    renderProfile()
    expect(await screen.findByText(/Could not load this learner’s tests/)).toBeInTheDocument()
    expect(screen.queryByText('No tests yet')).not.toBeInTheDocument()
    expect(screen.getByText('Free plan')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No tests yet')).toBeInTheDocument()
  })
})
