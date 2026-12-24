/**
 * The paper beside the editor, at page level: when "Show paper" is offered,
 * that "Show on paper" opens the panel on the question's page, that the panel
 * and "Crop from page" share ONE page provider, and that a crop for a
 * question with no known page opens on the page the panel is showing.
 *
 * The page and the panel are real; the sections editor and the crop modal are
 * stand-ins that expose what the page hands them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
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

const mockGetPageImage = vi.fn()
const mockCreateProvider = vi.fn()
vi.mock('../lib/paperPageProvider.js', () => ({
  createPaperPageProvider: (...args) => mockCreateProvider(...args),
}))

// Stand-in editor: per question, the two things a real card can ask for.
vi.mock('../components/QuizSectionsEditor', () => ({
  default: ({ sections, onStandaloneCropFromPage, onShowOnPaper }) => (
    <div data-testid="sections" data-can-show={onShowOnPaper ? 'yes' : 'no'}>
      {sections.map((section, index) => (
        section.kind === 'standalone' ? (
          <div key={section.id}>
            <button type="button" onClick={() => onStandaloneCropFromPage?.(index, section.question)}>
              crop question {index + 1}
            </button>
            <button type="button" onClick={() => onShowOnPaper?.(section.question.figureMeta?.sourcePage)}>
              show question {index + 1} on paper
            </button>
          </div>
        ) : null
      ))}
    </div>
  ),
}))
vi.mock('../components/ImageCropModal', () => ({
  default: ({ pageNumber }) => <div data-testid="crop-modal" data-page={pageNumber} />,
}))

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

const question = (id, extra = {}) => ({
  id, type: 'mcq', text: `Question ${id}`, options: ['1', '2', '3', '4'], correctAnswer: 0, marks: 1, ...extra,
})

async function openEditor(questions, quizExtra = { linkedPaperId: 'paper-1' }) {
  mockGetQuizById.mockResolvedValue({
    id: 'quiz-1', title: 'Paper quiz', createdBy: 'owner-1', subject: 'Science', grade: '7',
    status: 'draft', ...quizExtra,
  })
  mockGetQuestions.mockResolvedValue(questions.map((q, order) => ({ ...q, order })))
  render(<MemoryRouter><ToastProvider><EditQuizV2 /></ToastProvider></MemoryRouter>)
  await screen.findByText('Edit quiz')
}

beforeEach(() => {
  vi.clearAllMocks()
  mockGetPageImage.mockImplementation(page => Promise.resolve(`blob:page-${page}`))
  mockCreateProvider.mockImplementation(() => ({
    getPageImage: mockGetPageImage,
    getPageCount: () => Promise.resolve(12),
    dispose: () => {},
  }))
})

describe('EditQuizV2 — the paper beside the editor', () => {
  it('offers no paper button and no "Show on paper" for a quiz with no linked paper', async () => {
    await openEditor([question('q1')], {})
    expect(screen.queryByRole('button', { name: /Show paper/ })).toBeNull()
    expect(screen.getByTestId('sections').dataset.canShow).toBe('no')
    expect(mockCreateProvider).not.toHaveBeenCalled()
  })

  it('"Show paper" opens the panel on page 1 and loads nothing before it is pressed', async () => {
    await openEditor([question('q1')])
    expect(mockCreateProvider).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Show paper/ }))
    expect(await screen.findByAltText('Paper, page 1')).toBeTruthy()
    expect(mockCreateProvider).toHaveBeenCalledWith('paper-1')
    // The opener goes away while the panel is open; Close brings it back.
    expect(screen.queryByRole('button', { name: /Show paper/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close paper' }))
    expect(screen.queryByLabelText('Source paper')).toBeNull()
    expect(screen.getByRole('button', { name: /Show paper/ })).toBeTruthy()
  })

  it('works for a quiz made by the old converter too (sourcePastPaperId)', async () => {
    await openEditor([question('q1')], { sourcePastPaperId: 'old-paper' })
    fireEvent.click(screen.getByRole('button', { name: /Show paper/ }))
    await screen.findByAltText('Paper, page 1')
    expect(mockCreateProvider).toHaveBeenCalledWith('old-paper')
  })

  it('"Show on paper" opens the panel on that question\'s page', async () => {
    await openEditor([question('q1', { figureMeta: { sourcePage: 6 } })])
    fireEvent.click(screen.getByRole('button', { name: 'show question 1 on paper' }))
    expect(await screen.findByAltText('Paper, page 6')).toBeTruthy()
  })

  it('reopens on the page it was closed on', async () => {
    await openEditor([question('q1')])
    fireEvent.click(screen.getByRole('button', { name: /Show paper/ }))
    await screen.findByAltText('Paper, page 1')
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByAltText('Paper, page 2')
    fireEvent.click(screen.getByRole('button', { name: 'Close paper' }))
    fireEvent.click(screen.getByRole('button', { name: /Show paper/ }))
    expect(await screen.findByAltText('Paper, page 2')).toBeTruthy()
  })

  it('shares one page provider with "Crop from page"', async () => {
    await openEditor([question('q1')])
    fireEvent.click(screen.getByRole('button', { name: /Show paper/ }))
    await screen.findByAltText('Paper, page 1')
    fireEvent.click(screen.getByRole('button', { name: 'crop question 1' }))
    await screen.findByTestId('crop-modal')
    expect(mockCreateProvider).toHaveBeenCalledTimes(1)
  })

  it('a crop for a question with no known page opens on the page the panel shows', async () => {
    await openEditor([question('q1')])
    fireEvent.click(screen.getByRole('button', { name: /Show paper/ }))
    await screen.findByAltText('Paper, page 1')
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByAltText('Paper, page 3')
    fireEvent.click(screen.getByRole('button', { name: 'crop question 1' }))
    const modal = await screen.findByTestId('crop-modal')
    expect(modal.dataset.page).toBe('3')
  })

  it('a question with its own recorded page still crops from that page', async () => {
    await openEditor([question('q1', { figureMeta: { sourcePage: 6 } })])
    fireEvent.click(screen.getByRole('button', { name: /Show paper/ }))
    await screen.findByAltText('Paper, page 1')
    fireEvent.click(screen.getByRole('button', { name: 'crop question 1' }))
    const modal = await screen.findByTestId('crop-modal')
    expect(modal.dataset.page).toBe('6')
  })
})
