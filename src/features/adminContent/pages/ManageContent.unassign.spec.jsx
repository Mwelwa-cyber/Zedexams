/**
 * Behaviour test for the Unassign guard in /admin/content.
 *
 * Scope: one thing, because one thing is what broke. Unassign writes
 * `isPublished: false`, and BOTH read clauses on `quizzes/{id}` require that
 * field — so doing it to a quiz a past paper links to takes the paper's quiz
 * offline for every learner, paid included, while the paper goes on showing a
 * Start Quiz button. Twelve papers sat like that.
 *
 * `quizPaperLink.test.js` covers the detection. What THIS pins is the wiring:
 * that the menu item actually routes through the guard, that the write does
 * not happen until the admin confirms, and that an ordinary practice quiz is
 * not slowed down by a dialog it does not need. Re-pointing `unassign:` back
 * at the unguarded handler is a one-identifier edit; it should fail here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))

const mockUpdateQuiz = vi.fn().mockResolvedValue(undefined)
const mockGetAllQuizzes = vi.fn()
const mockDeleteQuiz = vi.fn().mockResolvedValue(undefined)
const mockListPapers = vi.fn()
const mockUpdatePaper = vi.fn().mockResolvedValue(undefined)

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
    deleteQuiz: mockDeleteQuiz,
    createQuiz: vi.fn(),
    saveQuestions: vi.fn(),
    getQuestions: mockGetQuestions,
  }),
}))
const mockGetAllLessons = vi.fn()

vi.mock('../../../utils/pastPapers', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    listAllPapersForAdmin: (...a) => mockListPapers(...a),
    updatePaper: (...a) => mockUpdatePaper(...a),
  }
})
// Pulls the document importer → the AI assistant → a real getFunctions(app)
// at module load; out of scope here (same reason as AdminPastPapers.spec).
vi.mock('../../../utils/paperToQuizConverter', () => ({ convertPaperToQuizDraft: vi.fn() }))
// examService calls getFunctions(app) at module load for the daily-exam
// callables. ManageContent only wants `todayString` from it.
vi.mock('../../../utils/examService', () => ({ todayString: () => '2026-07-31' }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin-1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => vi.fn() }
})

import ManageContent from './ManageContent'

const LINKED_QUIZ = {
  id: 'q-linked',
  title: 'Grade 7 Social Studies 2019 — Quiz',
  subject: 'social-studies',
  grade: '7',
  isPublished: true,
  publicAccess: true,
  quizType: 'past_paper',
  questionCount: 60,
}

const PLAIN_QUIZ = {
  id: 'q-plain',
  title: 'Fractions practice',
  subject: 'mathematics',
  grade: '7',
  isPublished: true,
  quizType: 'practice',
  questionCount: 10,
}

const LINKING_PAPER = {
  id: 'p-ss-2019',
  title: 'Grade 7 Social Studies Past Paper 2019',
  grade: '7',
  subject: 'social-studies',
  year: 2019,
  status: 'published',
  quizId: 'q-linked',
}

async function openRowMenu(user, quizTitle) {
  const row = (await screen.findByText(quizTitle)).closest('div[class]')
  expect(row).toBeTruthy()
  // The menu button is the only "More actions" control inside the row's card.
  const card = (await screen.findByText(quizTitle)).closest('li, div[class*="rounded"]') || row
  const button = card.querySelector('button[aria-label="More actions"]')
    || screen.getAllByLabelText('More actions')[0]
  await user.click(button)
}

beforeEach(() => {
  vi.clearAllMocks()
  mockGetQuestions.mockResolvedValue(GOOD)
  mockGetAllLessons.mockResolvedValue([])
  mockListPapers.mockResolvedValue([LINKING_PAPER])
  try { localStorage.setItem('zed:cl:tab', 'quizzes') } catch { /* jsdom */ }
})

describe('ManageContent — unassigning a quiz a past paper links to', () => {
  it('does not write until the admin confirms', async () => {
    mockGetAllQuizzes.mockResolvedValue([LINKED_QUIZ])
    const user = userEvent.setup()
    render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)

    await openRowMenu(user, LINKED_QUIZ.title)
    await user.click(await screen.findByText('Take down'))

    // The guard is the whole point: the destructive write must not have run.
    expect(mockUpdateQuiz).not.toHaveBeenCalled()
    expect(await screen.findByText(/attached to a past paper/i)).toBeInTheDocument()
  })

  it('names the paper that would break, and says the paper stays visible', async () => {
    mockGetAllQuizzes.mockResolvedValue([LINKED_QUIZ])
    const user = userEvent.setup()
    render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)

    await openRowMenu(user, LINKED_QUIZ.title)
    await user.click(await screen.findByText('Take down'))

    const dialog = await screen.findByText(/stays visible in the archive/i)
    expect(dialog).toBeInTheDocument()
    expect(screen.getByText(/Grade 7 Social Studies Past Paper 2019/)).toBeInTheDocument()
  })

  it('cancelling leaves the quiz published', async () => {
    mockGetAllQuizzes.mockResolvedValue([LINKED_QUIZ])
    const user = userEvent.setup()
    render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)

    await openRowMenu(user, LINKED_QUIZ.title)
    await user.click(await screen.findByText('Take down'))
    await user.click(screen.getByRole('button', { name: /cancel/i }))

    expect(mockUpdateQuiz).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(screen.queryByText(/attached to a past paper/i)).not.toBeInTheDocument()
    })
  })

  it('confirming still performs the unassign — this warns, it does not forbid', async () => {
    mockGetAllQuizzes.mockResolvedValue([LINKED_QUIZ])
    const user = userEvent.setup()
    render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)

    await openRowMenu(user, LINKED_QUIZ.title)
    await user.click(await screen.findByText('Take down'))
    await user.click(screen.getByRole('button', { name: /take it down anyway/i }))

    await waitFor(() => expect(mockUpdateQuiz).toHaveBeenCalledTimes(1))
    expect(mockUpdateQuiz).toHaveBeenCalledWith('q-linked', expect.objectContaining({ isPublished: false }))
    // ...and the quiz stays the paper's quiz, so publishing it again restores it as one.
    expect(mockUpdateQuiz).toHaveBeenCalledWith('q-linked', expect.objectContaining({ quizType: 'past_paper' }))
  })
})

describe('ManageContent — unassigning an ordinary practice quiz', () => {
  it('unassigns in one click, with no dialog', async () => {
    // The guard must not tax the common case.
    mockGetAllQuizzes.mockResolvedValue([PLAIN_QUIZ])
    mockListPapers.mockResolvedValue([])
    const user = userEvent.setup()
    render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)

    await openRowMenu(user, PLAIN_QUIZ.title)
    await user.click(await screen.findByText('Take down'))

    await waitFor(() => expect(mockUpdateQuiz).toHaveBeenCalledTimes(1))
    expect(mockUpdateQuiz).toHaveBeenCalledWith('q-plain', expect.objectContaining({ isPublished: false, quizType: null }))
    expect(screen.queryByText(/attached to a past paper/i)).not.toBeInTheDocument()
  })
})

describe('ManageContent — publishing one item from its row', () => {
  it('says so when the write is refused', async () => {
    mockGetAllQuizzes.mockResolvedValue([{ ...PLAIN_QUIZ, isPublished: false }])
    mockListPapers.mockResolvedValue([])
    mockUpdateQuiz.mockRejectedValueOnce(new Error('Missing or insufficient permissions.'))
    const user = userEvent.setup()
    render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)

    await openRowMenu(user, PLAIN_QUIZ.title)
    await user.click(await screen.findByText('Publish'))

    expect(await screen.findByText(/was not published/i)).toBeInTheDocument()
  })

  it('refuses a paper with no file a learner could open', async () => {
    mockGetAllQuizzes.mockResolvedValue([])
    const draft = { ...LINKING_PAPER, status: 'draft', quizId: null, assets: [{ role: 'mark-scheme', path: 'm.pdf' }] }
    mockListPapers.mockResolvedValue([draft])
    const user = userEvent.setup()
    render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)

    await user.click((await screen.findAllByText('Past Papers'))[0])
    await openRowMenu(user, draft.title)
    await user.click(await screen.findByText('Publish'))

    expect(await screen.findByText(/no file to open/i)).toBeInTheDocument()
    expect(mockUpdatePaper).not.toHaveBeenCalled()
  })

  it('refuses a quiz with no questions, and one with answers nobody chose', async () => {
    mockListPapers.mockResolvedValue([])
    for (const [questions, reason] of [
      [[], /It has no questions/],
      [[{ ...GOOD[0], correctAnswer: 0, answerKnown: false }], /1 question with no answer chosen/],
    ]) {
      mockGetAllQuizzes.mockResolvedValue([{ ...PLAIN_QUIZ, isPublished: false }])
      mockGetQuestions.mockResolvedValue(questions)
      const user = userEvent.setup()
      const { unmount } = render(<MemoryRouter><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>)
      await openRowMenu(user, PLAIN_QUIZ.title)
      await user.click(await screen.findByText('Publish'))
      expect((await screen.findAllByText(reason)).length).toBeGreaterThan(0)
      expect(screen.getByRole('link', { name: 'Open it to fix' })).toHaveAttribute('href', '/admin/quizzes/q-plain/edit')
      expect(mockUpdateQuiz).not.toHaveBeenCalled()
      unmount()
    }
  })
})

describe('ManageContent — bulk actions, the address and failed reads', () => {
  const open = (url = '/admin/content') => render(
    <MemoryRouter initialEntries={[url]}><ToastProvider><ManageContent /></ToastProvider></MemoryRouter>,
  )

  it('publishes the good quizzes and leaves the others, saying which', async () => {
    mockListPapers.mockResolvedValue([])
    mockGetAllQuizzes.mockResolvedValue([
      { ...PLAIN_QUIZ, id: 'good', title: 'Good quiz', isPublished: false },
      { ...PLAIN_QUIZ, id: 'empty', title: 'Empty quiz', isPublished: false },
    ])
    mockGetQuestions.mockImplementation(async id => (id === 'good' ? GOOD : []))
    const user = userEvent.setup()
    open()
    await screen.findByText('Good quiz')
    await user.click(screen.getByLabelText('Select all visible'))
    await user.click(screen.getByRole('button', { name: 'Publish' }))
    expect(await screen.findByText(/1 published\. 1 not published/)).toBeInTheDocument()
    expect(mockUpdateQuiz.mock.calls.map(c => c[0])).toEqual(['good'])
  })

  it('a bulk delete touches only the ticked rows still showing, and names them', async () => {
    mockListPapers.mockResolvedValue([])
    mockGetAllQuizzes.mockResolvedValue([
      { ...PLAIN_QUIZ, id: 'one', title: 'Fractions one' },
      { ...PLAIN_QUIZ, id: 'two', title: 'Decimals two' },
    ])
    const user = userEvent.setup()
    open()
    await screen.findByText('Fractions one')
    await user.click(screen.getByLabelText('Select all visible'))
    await user.type(screen.getByLabelText('Search content'), 'decimals')
    await waitFor(() => expect(screen.queryByText('Fractions one')).not.toBeInTheDocument())
    expect(screen.getByText(/1 more ticked is hidden/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Decimals two')
    await user.click(screen.getByRole('button', { name: 'Delete 1' }))
    await waitFor(() => expect(mockDeleteQuiz).toHaveBeenCalledTimes(1))
    expect(mockDeleteQuiz).toHaveBeenCalledWith('two')
  })

  it('names the live past paper before its quiz is deleted', async () => {
    mockGetAllQuizzes.mockResolvedValue([LINKED_QUIZ])
    const user = userEvent.setup()
    open()
    await openRowMenu(user, LINKED_QUIZ.title)
    await user.click(await screen.findByText('Delete'))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/Grade 7 Social Studies Past Paper 2019.*live now/)
    expect(mockDeleteQuiz).not.toHaveBeenCalled()
  })

  it('opens on the search and filters in the address', async () => {
    mockListPapers.mockResolvedValue([])
    mockGetAllQuizzes.mockResolvedValue([
      { ...PLAIN_QUIZ, id: 'one', title: 'Fractions one', isPublished: false },
      { ...PLAIN_QUIZ, id: 'two', title: 'Fractions two' },
      { ...PLAIN_QUIZ, id: 'three', title: 'Decimals', isPublished: false },
    ])
    open('/admin/content?q=fractions&type=draft')
    expect(await screen.findByText('Fractions one')).toBeInTheDocument()
    expect(screen.queryByText('Fractions two')).not.toBeInTheDocument()
    expect(screen.queryByText('Decimals')).not.toBeInTheDocument()
  })

  it('a subject saved as its code is listed under its name', async () => {
    mockListPapers.mockResolvedValue([])
    mockGetAllQuizzes.mockResolvedValue([
      { ...PLAIN_QUIZ, id: 'one', title: 'Paper quiz', subject: 'english' },
      { ...PLAIN_QUIZ, id: 'two', title: 'Our quiz', subject: 'English' },
    ])
    open()
    await screen.findByText('Paper quiz')
    expect(screen.getAllByLabelText(/^Select all in /)).toHaveLength(1)
  })

  it('a list that could not be read is never shown as empty', async () => {
    mockListPapers.mockResolvedValue([])
    mockGetAllQuizzes.mockRejectedValue(new Error('offline'))
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded')
    expect(screen.queryByText('No quizzes yet')).not.toBeInTheDocument()
    expect(mockGetAllQuizzes).toHaveBeenCalledWith(undefined, { throwOnError: true })
  })
})
