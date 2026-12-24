/**
 * Regression tests: the Quiz Editor must not quietly take a past paper's
 * live quiz offline.
 *
 * The outage (Grade 7 English 2020, Dec 2026): the Past Paper Studio made the
 * quiz live but left it labelled `status: 'draft'`. The editor trusted the
 * label, so the live quiz opened as a draft and a save wrote
 * `isPublished: false`. The paper stayed on the shelf; its Start Quiz button
 * answered "Quiz not available" for every learner, and the admin — who can
 * read unpublished quizzes — saw nothing wrong.
 *
 * Covered here, through the real editor:
 *   - a live quiz labelled draft is treated as live (the question appears),
 *   - nothing is written until the admin answers, and nothing on "Keep it live",
 *   - confirming still lets the admin take it offline on purpose,
 *   - quizzes this is not about (not live, or not a paper's) save as before,
 *   - every save of a paper's quiz keeps `quizType: 'past_paper'`.
 *
 * The pure rules have their own node test: ../lib/livePaperQuiz.test.js.
 * Mock header mirrors EditQuizV2.spec.jsx, except ConfirmDialog, which
 * renders here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
vi.mock('firebase/storage', () => ({
  ref: vi.fn(),
  uploadBytes: vi.fn(),
  getDownloadURL: vi.fn(),
}))

const mockGetQuizById = vi.fn()
const mockGetQuestions = vi.fn()
// Captured at module level (not inline vi.fn()s) so the editing tests below can
// assert on the actual save round-trip — clicking "Save draft" must call through
// to updateQuizWithQuestions with the quiz id.
const mockUpdateQuiz = vi.fn()
const mockUpdateQuizWithQuestions = vi.fn()
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({
    getQuizById: mockGetQuizById,
    getQuestions: mockGetQuestions,
    updateQuiz: mockUpdateQuiz,
    updateQuizWithQuestions: mockUpdateQuizWithQuestions,
  }),
}))

let mockAuth = { currentUser: { uid: 'owner-1' }, isAdmin: false }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))

// Firebase-touching / heavy leaves used only inside handlers or deep panels.
vi.mock('../../../utils/questionBankService', () => ({ captureQuestionsToBank: vi.fn() }))
vi.mock('../../../utils/aiAssistant', () => ({ suggestQuizAnswers: vi.fn() }))
vi.mock('../../../utils/quizStatus', () => ({ deriveQuizStatus: () => 'draft' }))
vi.mock('../../../editor/RichContent.jsx', () => ({ getRichPlainText: () => '' }))
// documentQuizImporter → testPaperDiagram calls getFunctions() at import time.
vi.mock('../../../services/quizImport/documentQuizImporter', () => ({
  importQuizDocument: vi.fn(),
  revokeImportedQuizAssets: vi.fn(),
}))

// A paper-linked quiz reads its paper once for the duration hint; not under test.
vi.mock('../lib/linkedPaper.js', () => ({ loadLinkedPaperTiming: async () => null }))

// Heavy child panels — render nothing so the editor's own shell is exercised.
vi.mock('../components/ImportQuizPanel', () => ({ default: () => null }))
vi.mock('../components/QuizSectionsEditor', () => ({ default: () => null }))
vi.mock('../components/QuizEditorPreviewPanel', () => ({ default: () => null }))
vi.mock('../components/QuizVerifyModal', () => ({ default: () => null }))
vi.mock('../components/BulkAnswerKey', () => ({ default: () => null }))
vi.mock('../components/ReviewPanel', () => ({ default: () => null }))
vi.mock('../components/StructuralValidationPanel', () => ({ default: () => null }))
vi.mock('../components/ImageCropModal', () => ({ default: () => null }))
vi.mock('../components/ImportReviewBanner', () => ({ default: () => null }))
vi.mock('../components/PastPaperReferenceBanner', () => ({ default: () => null }))
// Only its Update button, so a test can save a live quiz the way an admin does.
vi.mock('../components/QuizEditorActionBar', () => ({
  default: ({ onPublish }) => <button type="button" onClick={onPublish}>Update quiz</button>,
}))
vi.mock('../components/QuizEditorFloatingNav', () => ({ default: () => null }))
vi.mock('../components/QuizValidationChecklist', () => ({ default: () => null }))
vi.mock('../components/ReimportDiffModal', () => ({ default: () => null }))
vi.mock('../components/QuizWizardSteps', () => ({ default: () => null }))
vi.mock('../components/QuizStatusBadge', () => ({ default: () => null }))
vi.mock('../components/QuizPublishStep', () => ({ default: () => null }))
// A real-enough dialog: when open it shows its title and both buttons, so the
// tests can read the question and answer it either way.
vi.mock('../../../shared/components/ConfirmDialog', () => ({
  default: ({ open, title, message, confirmLabel, cancelLabel, onConfirm, onCancel }) => (
    open ? (
      <div role="alertdialog" aria-label={title}>
        <p>{message}</p>
        <button type="button" onClick={onConfirm}>{confirmLabel}</button>
        <button type="button" onClick={onCancel}>{cancelLabel}</button>
      </div>
    ) : null
  ),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => mockNavigate, useParams: () => ({ quizId: 'quiz-1' }) }
})

import EditQuizV2 from './EditQuizV2'

function renderEditor() {
  return render(<MemoryRouter><ToastProvider><EditQuizV2 /></ToastProvider></MemoryRouter>)
}

beforeEach(() => {
  vi.clearAllMocks()
  mockAuth = { currentUser: { uid: 'owner-1' }, isAdmin: false }
  mockGetQuestions.mockResolvedValue([])
  // Default the write paths to resolve so a save that reaches Firestore doesn't
  // hang on an undefined promise; the empty id-map is the "no new docs created"
  // shape applyAssignedIds expects.
  mockUpdateQuizWithQuestions.mockResolvedValue([])
  mockUpdateQuiz.mockResolvedValue(undefined)
})

// A minimally-valid MCQ so the save passes validation and reaches the write.
const validQuestion = {
  id: 'q-1',
  type: 'mcq',
  text: 'What is 2 + 2?',
  options: ['3', '4', '5', '6'],
  correctAnswer: 1,
  marks: 1,
  order: 0,
}

function loadQuiz(extra = {}) {
  mockGetQuizById.mockResolvedValue({
    id: 'quiz-1', title: 'Grade 7 English 2020 — Quiz', createdBy: 'owner-1',
    subject: 'English', grade: '7', status: 'draft', ...extra,
  })
  mockGetQuestions.mockResolvedValue([validQuestion])
}

async function openEditorAndSaveDraft() {
  renderEditor()
  await screen.findByText('Edit quiz')
  fireEvent.click(screen.getByRole('button', { name: /Save draft/ }))
}

describe('EditQuizV2 — a past paper\'s live quiz', () => {
  // The exact record the Studio left behind: live for learners, labelled draft.
  const livePaperQuiz = { isPublished: true, publicAccess: true, status: 'draft', linkedPaperId: 'paper-1' }

  it('asks before "Save draft" takes it offline, and writes nothing meanwhile', async () => {
    loadQuiz(livePaperQuiz)
    await openEditorAndSaveDraft()

    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveAccessibleName('This quiz is live on a past paper')
    expect(within(dialog).getByText(/paper stays visible/)).toBeInTheDocument()
    expect(mockUpdateQuizWithQuestions).not.toHaveBeenCalled()
  })

  it('"Keep it live" closes the question without writing', async () => {
    loadQuiz(livePaperQuiz)
    await openEditorAndSaveDraft()

    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep it live' }))

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(mockUpdateQuizWithQuestions).not.toHaveBeenCalled()
    expect(screen.queryByText('Changes saved as draft.')).not.toBeInTheDocument()
  })

  it('still lets the admin take it offline on purpose', async () => {
    loadQuiz(livePaperQuiz)
    await openEditorAndSaveDraft()

    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Take the quiz offline' }))

    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1))
    const [savedId, payload] = mockUpdateQuizWithQuestions.mock.calls[0]
    expect(savedId).toBe('quiz-1')
    expect(payload.status).toBe('draft')
    expect(payload.isPublished).toBe(false)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('asks the same for a quiz linked through the older sourcePastPaperId field', async () => {
    loadQuiz({ isPublished: true, status: 'published', sourcePastPaperId: 'paper-9' })
    await openEditorAndSaveDraft()

    expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
    expect(mockUpdateQuizWithQuestions).not.toHaveBeenCalled()
  })
})

describe('EditQuizV2 — saves the question is not about', () => {
  it('saves a paper quiz that is not live without asking', async () => {
    loadQuiz({ isPublished: false, status: 'draft', linkedPaperId: 'paper-1' })
    await openEditorAndSaveDraft()

    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(mockUpdateQuizWithQuestions.mock.calls[0][1].status).toBe('draft')
  })

  it('saves a live practice quiz with no paper as a draft without asking', async () => {
    // Unpublishing an ordinary quiz hides it everywhere at once — there is no
    // paper left behind advertising it, so the long-standing flow is kept.
    loadQuiz({ isPublished: true, status: 'published' })
    await openEditorAndSaveDraft()

    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(mockUpdateQuizWithQuestions.mock.calls[0][1].status).toBe('draft')
  })
})

describe('EditQuizV2 — a past paper\'s quiz keeps its type', () => {
  // Learner results copy quizType; without 'past_paper' a paper attempt counts
  // as an ordinary quiz, and a short paper lands in the practice library.
  const livePaperQuiz = {
    isPublished: true, publicAccess: true, status: 'published',
    linkedPaperId: 'paper-1', quizType: 'past_paper',
  }

  it('"Update" on the live quiz writes it back as a past paper\'s quiz', async () => {
    loadQuiz(livePaperQuiz)
    renderEditor()
    await screen.findByText('Edit quiz')
    fireEvent.click(screen.getByRole('button', { name: 'Update quiz' }))

    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1))
    const payload = mockUpdateQuizWithQuestions.mock.calls[0][1]
    expect(payload.isPublished).toBe(true)
    expect(payload.quizType).toBe('past_paper')
  })

  it('taking it offline on purpose keeps the type', async () => {
    loadQuiz(livePaperQuiz)
    await openEditorAndSaveDraft()

    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Take the quiz offline' }))

    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1))
    const payload = mockUpdateQuizWithQuestions.mock.calls[0][1]
    expect(payload.isPublished).toBe(false)
    expect(payload.quizType).toBe('past_paper')
  })

  it('a practice quiz saved as draft still loses its practice assignment', async () => {
    loadQuiz({ isPublished: true, status: 'published', quizType: 'practice' })
    await openEditorAndSaveDraft()

    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1))
    expect(mockUpdateQuizWithQuestions.mock.calls[0][1].quizType).toBeNull()
  })
})
