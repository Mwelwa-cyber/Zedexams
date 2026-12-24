/**
 * What happens to work done WHILE a save is being written, and to a Save
 * pressed while an autosave is. The page is real; the database call is held
 * open by the test, which is what a slow connection does.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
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
  default: ({ sections, onAddStandalone, onStandaloneChange, onStandaloneRemove }) => (
    <div data-testid="editor">
      <button type="button" onClick={onAddStandalone}>add</button>
      <button type="button" onClick={() => onStandaloneChange(0, 'topic', `edited ${Math.random()}`)}>edit first</button>
      <button
        type="button"
        onClick={() => {
          onStandaloneChange(sections.length - 1, 'text', 'A new one')
          onStandaloneChange(sections.length - 1, 'options', ['1', '2', '3', '4'])
        }}
      >
        fill last
      </button>
      <button type="button" onClick={() => onStandaloneRemove(sections.length - 1)}>remove last</button>
    </div>
  ),
}))
vi.mock('../components/QuizEditorActionBar', () => ({
  default: ({ dirty, onSaveDraft }) => (
    <div>
      <span data-testid="dirty">{String(dirty)}</span>
      <button type="button" onClick={() => onSaveDraft()}>save draft</button>
    </div>
  ),
}))
vi.mock('../components/ImportQuizPanel', () => ({ default: () => null }))
vi.mock('../components/QuizEditorPreviewPanel', () => ({ default: () => null }))
vi.mock('../components/QuizVerifyModal', () => ({ default: () => null }))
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
vi.mock('../../../shared/components/ConfirmDialog', () => ({ default: () => null }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => mockNavigate, useParams: () => ({ quizId: 'quiz-1' }) }
})

import EditQuizV2 from './EditQuizV2'


const click = name => fireEvent.click(screen.getByRole('button', { name }))
const dirty = () => screen.getByTestId('dirty').textContent
const call = n => mockUpdateQuizWithQuestions.mock.calls[n]
const tick = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

/** Each write waits until the test answers it. */
let writes
async function openEditor(questionCount = 2) {
  mockGetQuizById.mockResolvedValue({
    id: 'quiz-1', title: 'Paper quiz', createdBy: 'owner-1', subject: 'Science', grade: '7', status: 'draft',
  })
  mockGetQuestions.mockResolvedValue(Array.from({ length: questionCount }, (_, i) => ({
    id: `q-${i + 1}`, order: i + 1, type: 'mcq', text: `Stem ${i + 1}`, options: ['1', '2', '3', '4'], correctAnswer: 0, marks: 1,
  })))
  render(<MemoryRouter><ToastProvider><EditQuizV2 /></ToastProvider></MemoryRouter>)
  await screen.findByTestId('editor')
  vi.useFakeTimers()
}
const finishWrite = async (n) => {
  const questions = call(n)[2]
  await act(async () => { writes[n](questions.map((q, i) => ({ localId: q.localId, id: q._id || `new-${n}-${i}` }))) })
}

beforeEach(() => {
  vi.clearAllMocks()
  writes = []
  mockUpdateQuizWithQuestions.mockImplementation(() => new Promise(resolve => { writes.push(resolve) }))
})
afterEach(() => { vi.useRealTimers() })

describe('EditQuizV2 — work done while a save is running', () => {
  it('an edit made during an autosave stays unsaved and is written by the next one', async () => {
    await openEditor()
    click('edit first')
    await tick(11000)
    expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1)

    click('edit first')
    await finishWrite(0)
    expect(dirty()).toBe('true')

    await tick(11000)
    expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(2)
    await finishWrite(1)
    expect(dirty()).toBe('false')
  })

  it('a question removed during an autosave is still deleted by the next save', async () => {
    await openEditor()
    click('edit first')
    await tick(11000)
    click('remove last')
    await finishWrite(0)
    await tick(30000)
    expect(call(1)[3]).toEqual(['q-2'])
  })

  it('a new question removed during the autosave that created it is deleted too', async () => {
    await openEditor()
    click('add')
    await tick(11000)
    expect(call(0)[2]).toHaveLength(3)
    click('remove last')
    await finishWrite(0)
    await tick(30000)
    expect(call(1)[2]).toHaveLength(2)
    expect(call(1)[3]).toEqual(['new-0-2'])
  })

  it('Save during an autosave waits for it and reuses the new question ids', async () => {
    await openEditor()
    click('add')
    click('fill last')
    await tick(11000)
    expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1)

    click('save draft')
    await tick(100)
    expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1)
    await finishWrite(0)
    await tick(100)
    expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(2)
    expect(call(1)[2].map(q => q._id)).toEqual(['q-1', 'q-2', 'new-0-2'])
    await finishWrite(1)
    // The ids the autosave handed out are not an edit made during this save.
    expect(screen.queryByText(/not the changes you made/)).toBeNull()
    expect(screen.getByText('Changes saved as draft.')).toBeTruthy()
  })

  it('does not take the ids an autosave just handed out for an edit made during the save', async () => {
    await openEditor()
    click('add')
    click('fill last')
    await tick(11000)
    click('save draft')
    vi.useRealTimers()
    // Outside act(), where React renders when it does in a browser: AFTER the
    // waiting save has gone on. act() renders first and hides the fault.
    globalThis.IS_REACT_ACT_ENVIRONMENT = false
    try {
      writes[0](call(0)[2].map((q, i) => ({ localId: q.localId, id: q._id || `new-${i}` })))
      await vi.waitFor(() => expect(writes).toHaveLength(2))
      writes[1](call(1)[2].map(q => ({ localId: q.localId, id: q._id })))
      await vi.waitFor(() => expect(screen.getByText('Changes saved as draft.')).toBeTruthy())
    } finally {
      globalThis.IS_REACT_ACT_ENVIRONMENT = true
    }
  })
})
