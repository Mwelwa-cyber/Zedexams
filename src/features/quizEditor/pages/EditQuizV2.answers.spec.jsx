/**
 * The Quiz Editor on answers nobody chose, and on clearing a quiz: a paper's
 * missing answer is never shown or published as A, and "Clear quiz" deletes
 * nothing until the person presses Save.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
vi.mock('firebase/storage', () => ({ ref: vi.fn(), uploadBytes: vi.fn(), getDownloadURL: vi.fn() }))

const mockGetQuizById = vi.fn()
const mockGetQuestions = vi.fn()
const mockUpdateQuizWithQuestions = vi.fn()
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({
    getQuizById: mockGetQuizById,
    getQuestions: mockGetQuestions,
    updateQuiz: vi.fn(),
    updateQuizWithQuestions: mockUpdateQuizWithQuestions,
  }),
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'owner-1' }, isAdmin: true }),
}))
vi.mock('../../../utils/questionBankService', () => ({ captureQuestionsToBank: vi.fn() }))
vi.mock('../../../utils/aiAssistant', () => ({ suggestQuizAnswers: vi.fn() }))
vi.mock('../../../utils/quizStatus', () => ({ deriveQuizStatus: () => 'draft' }))
vi.mock('../../../editor/RichContent.jsx', () => ({ getRichPlainText: () => '' }))
vi.mock('../../../services/quizImport/documentQuizImporter', () => ({
  importQuizDocument: vi.fn(),
  revokeImportedQuizAssets: vi.fn(),
}))

vi.mock('../components/QuizSectionsEditor', () => ({
  default: ({ sections, onStandaloneChange }) => (
    <div data-testid="editor">
      <output data-testid="answers">{sections.map(s => `${s.question.text}:${s.question.correctAnswer}`).join(' | ')}</output>
      <button type="button" onClick={() => onStandaloneChange(1, 'correctAnswer', 2)}>answer second</button>
    </div>
  ),
}))
vi.mock('../components/QuizEditorActionBar', () => ({
  default: ({ onPublish }) => <button type="button" onClick={onPublish}>publish it</button>,
}))
vi.mock('../components/ImportQuizPanel', () => ({ default: () => null }))
vi.mock('../components/QuizEditorPreviewPanel', () => ({ default: () => null }))
vi.mock('../components/QuizVerifyModal', () => ({ default: ({ open }) => (open ? <p>quality check</p> : null) }))
vi.mock('../components/BulkAnswerKey', () => ({ default: () => null }))
vi.mock('../components/ReviewPanel', () => ({ default: () => null }))
vi.mock('../components/StructuralValidationPanel', () => ({ default: () => null }))
vi.mock('../components/ImageCropModal', () => ({ default: () => null }))
vi.mock('../components/ImportReviewBanner', () => ({ default: () => null }))
vi.mock('../components/PastPaperReferenceBanner', () => ({ default: () => null }))
vi.mock('../components/QuizEditorFloatingNav', () => ({ default: () => null }))
vi.mock('../components/QuizValidationChecklist', () => ({ default: () => null }))
vi.mock('../components/ReimportDiffModal', () => ({ default: () => null }))
vi.mock('../components/QuizWizardSteps', () => ({ default: () => null }))
vi.mock('../components/QuizStatusBadge', () => ({ default: () => null }))
vi.mock('../components/QuizPublishStep', () => ({ default: () => null }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => mockNavigate, useParams: () => ({ quizId: 'quiz-1' }) }
})

import EditQuizV2 from './EditQuizV2'



const q = (n, more = {}) => ({
  id: `q-${n}`, order: n, type: 'mcq', text: `Stem ${n}`, options: ['1', '2', '3', '4'], correctAnswer: 1, marks: 1, ...more,
})
async function openEditor(questions, quiz = {}) {
  mockGetQuizById.mockResolvedValue({
    id: 'quiz-1', title: 'Paper quiz', createdBy: 'owner-1', subject: 'Science', grade: '7', status: 'draft', ...quiz,
  })
  mockGetQuestions.mockResolvedValue(questions)
  render(<MemoryRouter><ToastProvider><EditQuizV2 /></ToastProvider></MemoryRouter>)
  await screen.findByTestId('editor')
}
const click = name => fireEvent.click(screen.getByRole('button', { name }))
const answers = () => screen.getByTestId('answers').textContent

beforeEach(() => {
  vi.clearAllMocks()
  mockUpdateQuizWithQuestions.mockResolvedValue([])
})
afterEach(() => { vi.useRealTimers() })

describe('EditQuizV2 — answers nobody chose', () => {
  it('shows none ticked, says how many, and will not publish until they are chosen', async () => {
    await openEditor([q(1), q(2, { correctAnswer: 0, answerKnown: false })])
    expect(answers()).toBe('Stem 1:1 | Stem 2:')
    expect(screen.getByText(/1 question has no answer yet/)).toBeInTheDocument()

    click('publish it')
    expect(screen.queryByText('quality check')).toBeNull()
    expect(mockUpdateQuizWithQuestions).not.toHaveBeenCalled()

    click('answer second')
    expect(screen.queryByText(/no answer yet/)).toBeNull()
    click('publish it')
    expect(await screen.findByText('quality check')).toBeInTheDocument()
  })

  it('an older import only asks for a check, and is not blocked', async () => {
    await openEditor([q(1, { requiresReview: true })], { linkedPaperId: 'p1' })
    expect(screen.getByText(/Check every answer before you publish/)).toBeInTheDocument()
    click('publish it')
    expect(await screen.findByText('quality check')).toBeInTheDocument()
  })
})

describe('EditQuizV2 — clearing a quiz', () => {
  it('asks, saves nothing by itself, and puts everything back', async () => {
    await openEditor([q(1), q(2)])
    click(/clear quiz/i)
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Nothing is deleted yet')
    vi.useFakeTimers()
    fireEvent.click(within(screen.getByRole('alertdialog')).getAllByRole('button').at(-1))
    expect(answers()).toBe(':')
    await act(async () => { await vi.advanceTimersByTimeAsync(40000) })
    expect(mockUpdateQuizWithQuestions).not.toHaveBeenCalled()

    click('Put everything back')
    expect(answers()).toBe('Stem 1:1 | Stem 2:1')
    vi.useRealTimers()
    await waitFor(() => expect(screen.queryByText(/This quiz was cleared/)).toBeNull())
  })
})

describe('EditQuizV2 — leaving', () => {
  it('leaving a draft saves it', async () => {
    mockGetQuizById.mockResolvedValue({ id: 'quiz-1', title: 'Paper quiz', createdBy: 'owner-1', subject: 'Science', grade: '7', status: 'draft' })
    mockGetQuestions.mockResolvedValue([q(1), q(2)])
    const { unmount } = render(<MemoryRouter><ToastProvider><EditQuizV2 /></ToastProvider></MemoryRouter>)
    await screen.findByTestId('editor')
    click('answer second')
    unmount()
    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1))
    expect(mockUpdateQuizWithQuestions.mock.calls[0][2][1].correctAnswer).toBe(2)
  })

  it('a live quiz with changes asks first', async () => {
    await openEditor([q(1), q(2)], { status: 'published', isPublished: true })
    click('answer second')
    fireEvent.click(screen.getByRole('link', { name: 'Back' }))
    expect(await screen.findByText(/learners still see the old version/)).toBeInTheDocument()
  })
})
