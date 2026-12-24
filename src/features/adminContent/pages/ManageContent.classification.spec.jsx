/**
 * Behaviour test: publishing a quiz from /admin/content classifies it by the
 * shared rule (utils/quizClassification.js), so a past paper's quiz stays a
 * past paper's quiz and an ordinary quiz is classified by length as before.
 *
 * The rules themselves are in lib/contentQuizClassification.test.js (plain
 * node). What THIS pins is the wiring: the row's Publish writes the shared
 * patch, and the card shows a "Past paper" pill instead of "Exam-only".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))

const mockUpdateQuiz = vi.fn().mockResolvedValue(undefined)
const mockGetAllQuizzes = vi.fn()
const mockGetAllLessons = vi.fn()
const mockListPapers = vi.fn()

// Publishing reads the questions first; one finished question is enough to pass.
const mockGetQuestions = vi.fn()
const GOOD = [{ id: 'x1', order: 1, type: 'mcq', text: 'Which is a noun?', options: ['run', 'table', 'red', 'fast'], correctAnswer: 1 }]

vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({
    getAllLessons: mockGetAllLessons,
    updateLesson: vi.fn(),
    deleteLesson: vi.fn(),
    getAllQuizzes: mockGetAllQuizzes,
    updateQuiz: mockUpdateQuiz,
    deleteQuiz: vi.fn(),
    createQuiz: vi.fn(),
    saveQuestions: vi.fn(),
    getQuestions: mockGetQuestions,
  }),
}))

vi.mock('../../../utils/pastPapers', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, listAllPapersForAdmin: (...a) => mockListPapers(...a) }
})
// Same reasons as ManageContent.unassign.spec.jsx: these reach getFunctions(app)
// at module load and are out of scope here.
vi.mock('../../../utils/paperToQuizConverter', () => ({ convertPaperToQuizDraft: vi.fn() }))
vi.mock('../../../utils/examService', () => ({ todayString: () => '2026-07-31' }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin-1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => vi.fn() }
})

import ManageContent from './ManageContent'

const PAPER_QUIZ = {
  id: 'q-paper',
  title: 'Grade 7 English 2019 — Quiz',
  subject: 'english',
  grade: '7',
  isPublished: false,
  quizType: 'past_paper',
  questionCount: 60,
  linkedPaperId: 'p-en-2019',
  sourcePastPaperId: 'p-en-2019',
}

const SHORT_QUIZ = {
  id: 'q-short',
  title: 'Fractions practice',
  subject: 'mathematics',
  grade: '7',
  isPublished: false,
  questionCount: 10,
}

async function publishFromMenu(user, title) {
  await screen.findByText(title)
  await user.click(screen.getAllByLabelText('More actions')[0])
  await user.click(await screen.findByText('Publish'))
}

beforeEach(() => {
  vi.clearAllMocks()
  mockGetQuestions.mockResolvedValue(GOOD)
  mockGetAllLessons.mockResolvedValue([])
  mockListPapers.mockResolvedValue([])
  try { localStorage.setItem('zed:cl:tab', 'quizzes') } catch { /* jsdom */ }
})

describe('ManageContent — publishing classifies by the shared rule', () => {
  it("keeps a past paper's quiz a past paper's quiz", async () => {
    mockGetAllQuizzes.mockResolvedValue([PAPER_QUIZ])
    const user = userEvent.setup()
    render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)

    await publishFromMenu(user, PAPER_QUIZ.title)

    await waitFor(() => expect(mockUpdateQuiz).toHaveBeenCalledTimes(1))
    const [id, patch] = mockUpdateQuiz.mock.calls[0]
    expect(id).toBe('q-paper')
    expect(patch).toMatchObject({ isPublished: true, status: 'published', quizType: 'past_paper' })
  })

  it('still makes a short ordinary quiz practice', async () => {
    mockGetAllQuizzes.mockResolvedValue([SHORT_QUIZ])
    const user = userEvent.setup()
    render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)

    await publishFromMenu(user, SHORT_QUIZ.title)

    await waitFor(() => expect(mockUpdateQuiz).toHaveBeenCalledTimes(1))
    expect(mockUpdateQuiz).toHaveBeenCalledWith('q-short', expect.objectContaining({
      isPublished: true, status: 'published', quizType: 'practice', examOnly: false,
    }))
  })

  it("labels a published past paper's quiz 'Past paper', not 'Exam-only'", async () => {
    mockGetAllQuizzes.mockResolvedValue([{ ...PAPER_QUIZ, isPublished: true }])
    render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)

    // The card, not the page: the stat tiles also carry an "Exam-only" label.
    const card = (await screen.findByText(PAPER_QUIZ.title)).closest('.group')
    expect(card).toBeTruthy()
    expect(within(card).getByText('Past paper')).toBeInTheDocument()
    expect(within(card).queryByText('Exam-only')).not.toBeInTheDocument()
    expect(within(card).queryByText('Unclassified')).not.toBeInTheDocument()
  })
})
