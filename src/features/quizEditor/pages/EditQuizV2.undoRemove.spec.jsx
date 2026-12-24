/**
 * "Question removed. Undo" in the Quiz Editor. The page, the undo hook, the
 * bar and the rules are real; the sections editor is a stand-in that lists
 * the cards and exposes the Remove calls the real one makes.
 *
 * What matters most here is the deletion queue: a removed question's document
 * (and, through the storage-cleanup trigger, its pictures) is deleted by the
 * next save. So Undo must take the id back out, autosave must wait while Undo
 * is on offer, and a manual save must close the offer.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'
import { UNDO_WINDOW_MS } from '../lib/removeUndo.js'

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

// Stand-in editor: one row per card in order, with the Remove calls the real
// editor makes — including the bulk delete, which removes the selected cards
// one call at a time in one tick, highest index first.
vi.mock('../components/QuizSectionsEditor', () => ({
  default: ({ sections, questionNumbers, onStandaloneRemove, onPassageRemove, onPassageQuestionRemove }) => (
    <div>
      <ol data-testid="cards">
        {sections.map((section, index) => (
          section.kind === 'passage' ? (
            <li key={section.id} data-card={`passage:${section.passage.questions.map(q => q._id).join(',')}`}>
              <button type="button" onClick={() => onPassageRemove(index)}>remove passage</button>
              {section.passage.questions.map((question, qi) => (
                <button key={question.localId} type="button" onClick={() => onPassageQuestionRemove(index, qi)}>
                  remove passage question {questionNumbers[question.localId]}
                </button>
              ))}
            </li>
          ) : (
            <li key={section.id} data-card={section.question._id}>
              <button type="button" onClick={() => onStandaloneRemove(index)}>
                remove question {questionNumbers[section.question.localId]}
              </button>
            </li>
          )
        ))}
      </ol>
      <button
        type="button"
        onClick={() => {
          const standalone = sections.map((s, i) => (s.kind === 'standalone' ? i : -1)).filter(i => i >= 0)
          const picked = [standalone[0], standalone[standalone.length - 1]]
          picked.sort((a, b) => b - a).forEach(i => onStandaloneRemove(i))
        }}
      >
        bulk delete first and last
      </button>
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

const question = (id, extra = {}) => ({
  id, type: 'mcq', text: `Stem ${id}`, options: ['1', '2', '3', '4'], correctAnswer: 0, marks: 1, ...extra,
})
const THREE = [question('q-1'), question('q-2'), question('q-3')]

async function openEditor(questions = THREE, quiz = {}) {
  mockGetQuizById.mockResolvedValue({
    id: 'quiz-1', title: 'Paper quiz', createdBy: 'owner-1', subject: 'Science', grade: '7',
    status: 'draft', ...quiz,
  })
  mockGetQuestions.mockResolvedValue(questions.map((q, order) => ({ order, ...q })))
  render(<MemoryRouter><ToastProvider><EditQuizV2 /></ToastProvider></MemoryRouter>)
  await screen.findByTestId('cards')
}

const cards = () => [...screen.getByTestId('cards').children].map(li => li.getAttribute('data-card'))
const click = name => fireEvent.click(screen.getByRole('button', { name }))
const queuedForDeletion = () => mockUpdateQuizWithQuestions.mock.calls.at(-1)[3]

beforeEach(() => {
  vi.clearAllMocks()
  mockUpdateQuizWithQuestions.mockResolvedValue([])
})
afterEach(() => {
  vi.useRealTimers()
})

describe('EditQuizV2 — undo removing a question', () => {
  it('names the removed question and puts it back in place', async () => {
    await openEditor()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    click('remove question 2')
    expect(cards()).toEqual(['q-1', 'q-3'])
    expect(screen.getByRole('status')).toHaveTextContent('Question 2 removed.')

    click('Undo')
    expect(cards()).toEqual(['q-1', 'q-2', 'q-3'])
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('an undone removal is not deleted by the next save', async () => {
    await openEditor()
    click('remove question 2')
    click('Undo')
    click(/Save draft/)
    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalled())
    expect(queuedForDeletion()).toEqual([])
    expect(mockUpdateQuizWithQuestions.mock.calls.at(-1)[2]).toHaveLength(3)
  })

  it('saving makes the removal final and closes the offer', async () => {
    await openEditor()
    click('remove question 2')
    click(/Save draft/)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalled())
    expect(queuedForDeletion()).toEqual(['q-2'])
  })

  it('only the latest removal can be undone', async () => {
    await openEditor()
    click('remove question 1')
    // A second click is a later event. (Removals made in ONE tick are a bulk
    // delete and are undone together — see the bulk test below.)
    await act(async () => {})
    click('remove question 1') // what was question 2
    expect(cards()).toEqual(['q-3'])
    click('Undo')
    expect(cards()).toEqual(['q-2', 'q-3'])
    click(/Save draft/)
    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalled())
    expect(queuedForDeletion()).toEqual(['q-1'])
  })

  it('Dismiss closes the offer and leaves the question removed', async () => {
    await openEditor()
    click('remove question 3')
    click('Dismiss')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(cards()).toEqual(['q-1', 'q-2'])
  })

  it('a bulk delete is undone as one', async () => {
    await openEditor()
    click('bulk delete first and last')
    expect(cards()).toEqual(['q-2'])
    expect(screen.getByRole('status')).toHaveTextContent('2 questions removed.')
    click('Undo')
    expect(cards()).toEqual(['q-1', 'q-2', 'q-3'])
    click(/Save draft/)
    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalled())
    expect(queuedForDeletion()).toEqual([])
  })

  const WITH_PASSAGE = [
    question('q-1'),
    question('q-2', { passageId: 'p-1' }),
    question('q-3', { passageId: 'p-1' }),
    question('q-4'),
  ]
  const PASSAGE_QUIZ = { passages: [{ id: 'p-1', title: 'The river', passageText: 'Text', order: 1 }] }

  it('a question inside a passage goes back into the passage', async () => {
    await openEditor(WITH_PASSAGE, PASSAGE_QUIZ)
    const before = cards()
    click('remove passage question 2')
    expect(cards()).not.toEqual(before)
    expect(screen.getByRole('status')).toHaveTextContent('Question 2 removed.')
    click('Undo')
    expect(cards()).toEqual(before)
  })

  it('a whole passage comes back with its questions', async () => {
    await openEditor(WITH_PASSAGE, PASSAGE_QUIZ)
    const before = cards()
    click('remove passage')
    expect(cards()).toEqual(['q-1', 'q-4'])
    expect(screen.getByRole('status')).toHaveTextContent('Passage and 2 questions removed.')
    click('Undo')
    expect(cards()).toEqual(before)
    click(/Save draft/)
    await waitFor(() => expect(mockUpdateQuizWithQuestions).toHaveBeenCalled())
    expect(queuedForDeletion()).toEqual([])
  })

  it('autosave waits while Undo is on offer, then deletes once the offer has gone', async () => {
    await openEditor()
    vi.useFakeTimers()
    click('remove question 2')

    // The idle autosave tick (5s) lands inside the undo window: no write.
    await act(async () => { await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS - 500) })
    expect(mockUpdateQuizWithQuestions).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toBeInTheDocument()

    // The bar closes by itself; the next tick saves and the delete goes out.
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1)
    // …and once: the quiz is clean again, so later ticks write nothing.
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(mockUpdateQuizWithQuestions).toHaveBeenCalledTimes(1)
    expect(queuedForDeletion()).toEqual(['q-2'])
  })

  it('the bar does not close while the pointer is on it', async () => {
    await openEditor()
    vi.useFakeTimers()
    click('remove question 2')
    fireEvent.mouseEnter(screen.getByRole('status'))
    await act(async () => { await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS * 3) })
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(mockUpdateQuizWithQuestions).not.toHaveBeenCalled()
    fireEvent.mouseLeave(screen.getByRole('status'))
    await act(async () => { await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS + 100) })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
