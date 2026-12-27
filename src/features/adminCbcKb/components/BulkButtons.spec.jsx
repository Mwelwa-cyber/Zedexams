import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const createQuiz = vi.fn()
const makeQuestions = vi.fn()
const available = vi.fn()

vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'a1' } }) }))
vi.mock('../../../hooks/useStudioAvailability', () => ({ default: () => ({ isAvailable: (t) => available(t) }) }))
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => ({ createQuiz: (...a) => createQuiz(...a), saveQuestions: async () => {} }) }))
vi.mock('../../../utils/aiAssistant', () => ({ generateAIQuizQuestions: (...a) => makeQuestions(...a) }))

import BulkPublishQuizzesButton from './BulkPublishQuizzesButton'

const topics = [
  { grade: 'G7', subject: 'mathematics', topic: 'Ratio' },
  { grade: 'G7', subject: 'mathematics', topic: 'Sets' },
]
const show = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>)

beforeEach(() => {
  createQuiz.mockReset().mockResolvedValue('quiz')
  makeQuestions.mockReset().mockResolvedValue({
    questions: [{ text: 'Q', options: ['a', 'b', 'c', 'd'], correctAnswer: 0 }],
  })
  available.mockReset().mockImplementation((t) => t === 'lesson_plan')
})

describe('Draft quizzes', () => {
  it('says learners see nothing yet, saves unpublished drafts and says so', async () => {
    show(<BulkPublishQuizzesButton topics={topics} />)
    fireEvent.click(screen.getByRole('button', { name: 'Draft 2 quizzes' }))
    const dialog = screen.getByRole('dialog', { name: 'Draft quizzes' })
    expect(dialog).toHaveTextContent('Learners see nothing until you publish them.')
    fireEvent.click(screen.getByRole('button', { name: 'Draft 2' }))
    expect(await screen.findByText('2 quizzes are saved as drafts.')).toBeInTheDocument()
    expect(createQuiz.mock.calls.map(([quiz]) => quiz.isPublished)).toEqual([false, false])
    expect(screen.getByRole('link', { name: 'Check and publish them' })).toHaveAttribute('href', '/admin/content')
  })

  it('names the topics that were not made, without the machine error', async () => {
    makeQuestions.mockRejectedValueOnce(new Error('functions/internal 500'))
    show(<BulkPublishQuizzesButton topics={topics} />)
    fireEvent.click(screen.getByRole('button', { name: 'Draft 2 quizzes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draft 2' }))
    expect(await screen.findByText(/Not made: Ratio/)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).not.toHaveTextContent('functions/internal')
  })
})
