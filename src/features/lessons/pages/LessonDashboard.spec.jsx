import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const { getMyLessons } = vi.hoisted(() => ({ getMyLessons: vi.fn() }))
const firestore = {
  getMyLessons, getAllLessons: vi.fn(), updateLesson: vi.fn(), deleteLesson: vi.fn(),
  submitForApproval: vi.fn(), withdrawFromApproval: vi.fn(),
}
const auth = { currentUser: { uid: 't1' }, isAdmin: false }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => firestore }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import LessonDashboard from './LessonDashboard'

const open = () => render(<MemoryRouter initialEntries={['/teacher/lessons']}><LessonDashboard /></MemoryRouter>)

beforeEach(() => vi.clearAllMocks())

describe('LessonDashboard', () => {
  it('offers Edit and Delete only on a lesson the author may still change', async () => {
    getMyLessons.mockResolvedValue([
      { id: 'draft', title: 'Draft one', status: 'draft', isPublished: false },
      { id: 'live', title: 'Live one', status: 'published', isPublished: true },
    ])
    open()
    await screen.findByText('Live one')
    expect(screen.getAllByRole('link', { name: 'Edit' }).map((a) => a.getAttribute('href'))).toEqual(['/teacher/lessons/draft/edit'])
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(1)
    // View opens the teacher preview, never the learner-only page.
    expect(screen.getAllByRole('link', { name: 'View' }).map((a) => a.getAttribute('href')))
      .toEqual(['/teacher/lessons/draft', '/teacher/lessons/live'])
  })

  it('says the lessons could not load instead of showing an empty list', async () => {
    getMyLessons.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([{ id: 'a', title: 'Back again' }])
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Back again')).toBeInTheDocument()
  })

  it('says a sent lesson is being checked, and what sending does', async () => {
    getMyLessons.mockResolvedValue([
      { id: 'd', title: 'Mine', status: 'draft' },
      { id: 'p', title: 'Sent', status: 'pending' },
    ])
    open()
    await screen.findByText('Sent')
    expect(screen.getByRole('button', { name: 'Send for checking' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Take back' })).toBeInTheDocument()
    expect(screen.getByText(/an admin checks it, then learners can open it/)).toBeInTheDocument()
  })
})
