/**
 * "This paper is 75 minutes — use that?" — the Quiz Editor's hint for a
 * past-paper quiz still on the old default time. The page and
 * lib/paperDurationHint.js are real; the one Firestore read is stubbed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
vi.mock('firebase/storage', () => ({ ref: vi.fn(), uploadBytes: vi.fn(), getDownloadURL: vi.fn() }))

const mockGetQuizById = vi.fn()
const mockGetQuestions = vi.fn()
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({
    getQuizById: mockGetQuizById,
    getQuestions: mockGetQuestions,
    updateQuiz: vi.fn(),
    updateQuizWithQuestions: vi.fn().mockResolvedValue([]),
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

const mockLoadTiming = vi.fn()
vi.mock('../lib/linkedPaper.js', () => ({ loadLinkedPaperTiming: (...args) => mockLoadTiming(...args) }))
vi.mock('../components/QuizSectionsEditor', () => ({ default: () => null }))
vi.mock('../components/ImageCropModal', () => ({ default: () => null }))
vi.mock('../components/ImportQuizPanel', () => ({ default: () => null }))
vi.mock('../components/QuizEditorPreviewPanel', () => ({ default: () => null }))
vi.mock('../components/QuizVerifyModal', () => ({ default: () => null }))
vi.mock('../components/BulkAnswerKey', () => ({ default: () => null }))
vi.mock('../components/ReviewPanel', () => ({ default: () => null }))
vi.mock('../components/StructuralValidationPanel', () => ({ default: () => null }))
vi.mock('../components/ImportReviewBanner', () => ({ default: () => null }))
vi.mock('../components/PastPaperReferenceBanner', () => ({ default: () => null }))
vi.mock('../components/QuizEditorActionBar', () => ({ default: () => null }))
vi.mock('../components/QuizEditorFloatingNav', () => ({ default: () => null }))
vi.mock('../components/QuizValidationChecklist', () => ({ default: () => null }))
vi.mock('../components/ReimportDiffModal', () => ({ default: () => null }))
vi.mock('../components/QuizWizardSteps', () => ({ default: () => null }))
vi.mock('../components/QuizStatusBadge', () => ({ default: () => null }))
vi.mock('../components/QuizPublishStep', () => ({ default: () => null }))
vi.mock('../../../shared/components/ConfirmDialog', () => ({ default: () => null }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => vi.fn(), useParams: () => ({ quizId: 'quiz-1' }) }
})

import EditQuizV2 from './EditQuizV2'

async function openEditor(quiz = {}) {
  mockGetQuizById.mockResolvedValue({
    id: 'quiz-1', title: 'Paper quiz', createdBy: 'owner-1', subject: 'Mathematics', grade: '7',
    status: 'draft', linkedPaperId: 'paper-1', ...quiz,
  })
  mockGetQuestions.mockResolvedValue([])
  render(<MemoryRouter><ToastProvider><EditQuizV2 /></ToastProvider></MemoryRouter>)
  await screen.findByText('Edit quiz')
}

const durationSelect = () => screen.getByLabelText('Quiz duration in minutes')

beforeEach(() => {
  vi.clearAllMocks()
  mockLoadTiming.mockResolvedValue({ grade: '7', subject: 'mathematics', durationMinutes: 75, printedSpec: null })
})

describe('EditQuizV2 — the paper\'s own time, offered not applied', () => {
  it('offers the paper\'s time on a linked quiz still at 30, and changes nothing by itself', async () => {
    await openEditor()
    expect(await screen.findByText('This paper is 75 minutes — use that?', { exact: false })).toBeInTheDocument()
    expect(mockLoadTiming).toHaveBeenCalledWith('paper-1')
    // Not applied automatically, and the quiz is not marked unsaved.
    expect(durationSelect().value).toBe('30')
    expect(screen.queryByText('● Unsaved changes')).not.toBeInTheDocument()
  })

  it('one tap sets the time, marks the quiz unsaved and removes the hint', async () => {
    await openEditor()
    fireEvent.click(await screen.findByRole('button', { name: 'Use 75 minutes' }))
    expect(durationSelect().value).toBe('75')
    expect(await screen.findByText('● Unsaved changes')).toBeInTheDocument()
    expect(screen.queryByText(/use that\?/)).toBeNull()
  })

  it('"Keep 30 minutes" dismisses the hint and leaves the time alone', async () => {
    await openEditor()
    fireEvent.click(await screen.findByRole('button', { name: 'Keep 30 minutes' }))
    expect(screen.queryByText(/use that\?/)).toBeNull()
    expect(durationSelect().value).toBe('30')
    expect(screen.queryByText('● Unsaved changes')).not.toBeInTheDocument()
  })

  it('does not read the paper or hint when the quiz already has another time', async () => {
    await openEditor({ duration: 60 })
    expect(mockLoadTiming).not.toHaveBeenCalled()
    expect(screen.queryByText(/use that\?/)).toBeNull()
  })

  it('does not read a paper for a quiz that is not linked to one', async () => {
    await openEditor({ linkedPaperId: null })
    expect(mockLoadTiming).not.toHaveBeenCalled()
    expect(screen.queryByText(/use that\?/)).toBeNull()
  })

  it('shows nothing when the paper cannot be read', async () => {
    mockLoadTiming.mockResolvedValue(null)
    await openEditor()
    await waitFor(() => expect(mockLoadTiming).toHaveBeenCalled())
    expect(screen.queryByText(/use that\?/)).toBeNull()
  })

  it('shows nothing when the paper is itself 30 minutes', async () => {
    mockLoadTiming.mockResolvedValue({ grade: '7', subject: 'mathematics', durationMinutes: 30, printedSpec: null })
    await openEditor()
    await waitFor(() => expect(mockLoadTiming).toHaveBeenCalled())
    expect(screen.queryByText(/use that\?/)).toBeNull()
  })

  it('also works for a quiz linked by the older sourcePastPaperId field', async () => {
    await openEditor({ linkedPaperId: null, sourcePastPaperId: 'paper-old' })
    expect(await screen.findByRole('button', { name: 'Use 75 minutes' })).toBeInTheDocument()
    expect(mockLoadTiming).toHaveBeenCalledWith('paper-old')
  })
})
