/**
 * All quizzes: the list says only what is true. No blank "min", no dead tile
 * for a subject with nothing in it, and a search that finds nothing says so.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../components/subscription/UpgradeModal', () => ({ default: () => <p>UPGRADE</p> }))
const getQuizzes = vi.fn()
vi.mock('../../../hooks/useLearnerFirestore', () => ({ useLearnerFirestore: () => ({ getQuizzes }) }))
const mockGrade = '7'
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: { grade: mockGrade }, isAdmin: false, isTeacher: false }),
}))
let mockDemoOnly = false
vi.mock('../../../hooks/useSubscription', () => ({
  useSubscription: () => ({ isDemoOnly: mockDemoOnly, accessBadge: { label: mockDemoOnly ? 'Free' : 'Premium', color: 'gray' } }),
}))

import QuizList from './QuizList'

const LONG = '1.3 Intensive Reading and Comprehension of Longer Passages — Practice Quiz'
const QUIZZES = [
  { id: 'e1', title: LONG, subject: 'English', term: '', questionCount: 10, totalMarks: 10 },
  { id: 'e2', title: 'Nouns', subject: 'English', term: '1', questionCount: 5, duration: 15, totalMarks: 5, isDemo: true },
]

beforeEach(() => {
  localStorage.setItem('zedexams:quizzes-onboarded', 'true')
  mockDemoOnly = false
  getQuizzes.mockReset().mockImplementation(({ term }) => Promise.resolve(QUIZZES.filter((q) => !term || q.term === term)))
})

const mount = () => render(<MemoryRouter><QuizList /></MemoryRouter>)

describe('QuizList', () => {
  it('leaves out a missing length and term, and names the empty subjects in one line', async () => {
    const { container } = mount()
    fireEvent.click(await screen.findByRole('button', { name: /English/ }))
    const row = screen.getByRole('button', { name: `Start ${LONG}` })
    expect(row).toHaveTextContent('10 questions')
    expect(row).not.toHaveTextContent(/min|Term/)
    expect(screen.getByRole('button', { name: 'Start Nouns' })).toHaveTextContent('15 min')
    expect(screen.queryByText('Coming soon')).toBeNull()
    expect(container.querySelectorAll('.zs-ql-subject')).toHaveLength(1)
    expect(screen.getByText(/No quizzes yet for Grade 7: .*Mathematics/)).toBeInTheDocument()
  })

  it('says a search matched nothing, and shows only the subjects that match', async () => {
    mount()
    await screen.findByRole('button', { name: /English/ })
    fireEvent.change(screen.getByPlaceholderText(/Search by title/), { target: { value: 'nouns' } })
    await waitFor(() => expect(screen.queryByText(/No quizzes yet for/)).toBeNull())
    expect(await screen.findByRole('button', { name: 'Start Nouns' })).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText(/Search by title/), { target: { value: 'zzz' } })
    expect(await screen.findByText('No quiz matches your search')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show all quizzes' }))
    expect(await screen.findByRole('button', { name: /English/ })).toBeInTheDocument()
  })

  it('an empty term is not called an empty grade', async () => {
    mount()
    await screen.findByRole('button', { name: /English/ })
    fireEvent.click(screen.getByRole('button', { name: /^Term 3/ }))
    expect(await screen.findByText('No quiz is marked for Term 3 yet')).toBeInTheDocument()
    expect(screen.queryByText(/have been published/)).toBeNull()
  })

  it('a free learner gets one Unlock per locked quiz and a way to free questions', async () => {
    mockDemoOnly = true
    mount()
    expect(await screen.findByRole('link', { name: 'Take a quiz has free questions' })).toHaveAttribute('href', '/take-quiz')
    fireEvent.click(await screen.findByRole('button', { name: /English/ }))
    const locked = screen.getByRole('button', { name: `Unlock ${LONG}` })
    expect(locked).not.toHaveTextContent('Locked')
    fireEvent.click(locked)
    expect(screen.getByText('UPGRADE')).toBeInTheDocument()
  })
})
