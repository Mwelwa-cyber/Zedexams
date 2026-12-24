/**
 * All quizzes: the list says only what is true. No blank "min", no dead tile
 * for a subject with nothing in it, and a search that finds nothing says so.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../learnerHome', () => ({ subjectIdOf: () => null, subjectPictureUrl: () => null }))
const requestUnlock = vi.fn()
vi.mock('../../../services/entitlements', () => ({ useUnlockFlow: () => ({ requestUnlock }) }))
const getQuizzes = vi.fn()
vi.mock('../../../hooks/useLearnerFirestore', () => ({ useLearnerFirestore: () => ({ getQuizzes }) }))
const mockGrade = '7'
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: { grade: mockGrade }, isAdmin: false, isTeacher: false }),
}))
let mockDemoOnly = false
vi.mock('../../../hooks/useSubscription', () => ({
  useSubscription: () => ({ isDemoOnly: mockDemoOnly }),
}))

import QuizList from './QuizList'

const NAME = '1.3 Intensive Reading and Comprehension of Longer Passages'
const LONG = `${NAME} — Practice Quiz`
const QUIZZES = [
  { id: 'e1', title: LONG, subject: 'English', term: '', questionCount: 10, totalMarks: 10 },
  { id: 'e2', title: 'Nouns', subject: 'English', term: '1', questionCount: 5, duration: 15, totalMarks: 5, isDemo: true },
]

beforeEach(() => {
  localStorage.setItem('zedexams:quizzes-onboarded', 'true')
  mockDemoOnly = false
  requestUnlock.mockReset()
  getQuizzes.mockReset().mockResolvedValue(QUIZZES)
})

const mount = () => render(<MemoryRouter><QuizList /></MemoryRouter>)

describe('QuizList', () => {
  it('leaves out a missing length and term, and names the empty subjects in one line', async () => {
    const { container } = mount()
    fireEvent.click(await screen.findByRole('button', { name: /English/ }))
    const row = screen.getByRole('button', { name: `Start ${NAME}` })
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
    fireEvent.change(screen.getByPlaceholderText(/Search a topic/), { target: { value: 'nouns' } })
    await waitFor(() => expect(screen.queryByText(/No quizzes yet for/)).toBeNull())
    expect(await screen.findByRole('button', { name: 'Start Nouns' })).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText(/Search a topic/), { target: { value: 'zzz' } })
    expect(await screen.findByText('No quiz matches your search')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show all quizzes' }))
    expect(await screen.findByRole('button', { name: /English/ })).toBeInTheDocument()
  })

  it('offers only the terms a quiz really carries, and filters by them', async () => {
    mount()
    await screen.findByRole('button', { name: /English/ })
    expect(screen.queryByRole('button', { name: /^Term 2/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Term 3/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /English/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Term 1/ }))
    expect(screen.getByRole('button', { name: 'Start Nouns' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: `Start ${NAME}` })).toBeNull()
    // One read for the grade, whatever is picked after it.
    expect(new Set(getQuizzes.mock.calls.map(([f]) => JSON.stringify(f)))).toEqual(new Set(['{"grade":"7"}']))
  })

  it('no term chips at all when no quiz carries a term', async () => {
    getQuizzes.mockResolvedValue([QUIZZES[0]])
    mount()
    await waitFor(() => expect(screen.getByText('1 quiz for Grade 7')).toBeInTheDocument())
    expect(screen.queryByRole('group', { name: 'Pick a term' })).toBeNull()
  })

  it('says the lock once, with the free way on as the main button', async () => {
    mockDemoOnly = true
    mount()
    await screen.findByRole('button', { name: /English/ })
    expect(screen.getAllByText(/Premium/)).toHaveLength(1)
    expect(screen.getByText(/1 here is free to try/)).toBeInTheDocument()
    const free = screen.getByRole('link', { name: 'Take a quiz' })
    expect(free).toHaveAttribute('href', '/take-quiz')
    expect(free).toHaveClass('lhx-btn-primary')
    expect(screen.queryByText(/upgrade|demo|locked/i)).toBeNull()
  })

  it('keeps the grade and term behind one closed line that names what is picked', async () => {
    const { container } = mount()
    await screen.findByRole('button', { name: /English/ })
    const more = container.querySelector('details.zs-ql-more')
    expect(more).not.toBeNull()
    expect(more.open).toBe(false)
    expect(more.querySelector('summary')).toHaveTextContent('Grade 7 · All terms')
    expect(more.querySelector('[aria-label="Pick your grade"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Term 1/ }))
    expect(more.querySelector('summary')).toHaveTextContent('Grade 7 · Term 1')
  })

  it('a locked row marks itself with a small lock and says "Unlock" only in its name', async () => {
    mockDemoOnly = true
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /English/ }))
    const locked = screen.getByRole('button', { name: `Unlock ${NAME}` })
    expect(locked).not.toHaveTextContent(/Unlock|Start/)
    expect(locked.querySelectorAll('svg')).toHaveLength(1)
    const free = screen.getByRole('button', { name: 'Start Nouns' })
    expect(free).toHaveTextContent('Free')
    expect(free).toHaveTextContent('5 questions · 15 min · Term 1')
  })

  it('every lock opens the unlock sheet the rest of the app opens', async () => {
    mockDemoOnly = true
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /English/ }))
    fireEvent.click(screen.getByRole('button', { name: `Unlock ${NAME}` }))
    fireEvent.click(screen.getByRole('button', { name: 'Unlock all quizzes' }))
    expect(requestUnlock.mock.calls).toEqual([
      ['FULL_ACCESS', { screen: 'quiz-library' }],
      ['FULL_ACCESS', { screen: 'quiz-library' }],
    ])
  })
})
