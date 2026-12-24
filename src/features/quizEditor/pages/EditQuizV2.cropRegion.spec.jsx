/**
 * Where the crop box starts when a question's picture is cropped from the
 * source paper. The page and the rules are real; the sections editor and the
 * crop modal are stand-ins that expose what the page hands them.
 *
 * NOT covered here: the upload after a crop (it compresses through a canvas,
 * which jsdom does not have). What a finished crop records is pinned by the
 * plain-node test lib/paperCropDefaults.test.js.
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
vi.mock('../lib/paperPageProvider.js', () => ({
  createPaperPageProvider: () => ({
    getPageImage: mockGetPageImage,
    getPageCount: () => Promise.resolve(12),
    dispose: () => {},
  }),
}))

// Stand-in editor: one button per standalone question that asks the page to
// crop that question from the paper, exactly as the real card does.
vi.mock('../components/QuizSectionsEditor', () => ({
  default: ({ sections, onStandaloneCropFromPage }) => (
    <div>
      {sections.map((section, index) => (
        section.kind === 'standalone' ? (
          <button key={section.id} type="button" onClick={() => onStandaloneCropFromPage(index, section.question)}>
            crop question {index + 1}
          </button>
        ) : null
      ))}
    </div>
  ),
}))
// Stand-in modal: prints the page and box it was opened with.
vi.mock('../components/ImageCropModal', () => ({
  default: ({ initialBox, pageNumber, onNextPage }) => (
    <div data-testid="crop-modal" data-page={pageNumber} data-box={JSON.stringify(initialBox)}>
      <button type="button" onClick={onNextPage}>next page</button>
    </div>
  ),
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

const BOX = { x: 0.2, y: 0.4, w: 0.5, h: 0.25 }
const question = (id, extra = {}) => ({
  id, type: 'mcq', text: `Question ${id}`, options: ['1', '2', '3', '4'], correctAnswer: 0, marks: 1, ...extra,
})

async function openEditor(questions) {
  mockGetQuizById.mockResolvedValue({
    id: 'quiz-1', title: 'Paper quiz', createdBy: 'owner-1', subject: 'Science', grade: '7',
    status: 'draft', linkedPaperId: 'paper-1',
  })
  mockGetQuestions.mockResolvedValue(questions.map((q, order) => ({ ...q, order })))
  render(<MemoryRouter><ToastProvider><EditQuizV2 /></ToastProvider></MemoryRouter>)
  await screen.findByText('Edit quiz')
}

beforeEach(() => {
  vi.clearAllMocks()
  mockGetPageImage.mockImplementation(page => Promise.resolve(`blob:page-${page}`))
})

describe('EditQuizV2 — where the crop box starts', () => {
  it('opens on the region recorded for the question, on its recorded page', async () => {
    await openEditor([question('q1', { figureMeta: { sourcePage: 6, box: BOX } })])
    fireEvent.click(screen.getByRole('button', { name: 'crop question 1' }))
    const modal = await screen.findByTestId('crop-modal')
    expect(mockGetPageImage).toHaveBeenCalledWith(6)
    expect(modal.dataset.page).toBe('6')
    expect(JSON.parse(modal.dataset.box)).toEqual(BOX)
  })

  it('drops the recorded region when the admin moves to another page', async () => {
    await openEditor([question('q1', { figureMeta: { sourcePage: 6, box: BOX } })])
    fireEvent.click(screen.getByRole('button', { name: 'crop question 1' }))
    await screen.findByTestId('crop-modal')
    fireEvent.click(screen.getByRole('button', { name: 'next page' }))
    await screen.findByText((_, node) => node?.dataset?.testid === 'crop-modal' && node.dataset.page === '7')
    expect(JSON.parse(screen.getByTestId('crop-modal').dataset.box)).toBeNull()
  })

  it('gives a question with no recorded region no box, so the modal uses its centred default', async () => {
    await openEditor([question('q1')])
    fireEvent.click(screen.getByRole('button', { name: 'crop question 1' }))
    const modal = await screen.findByTestId('crop-modal')
    expect(modal.dataset.page).toBe('1')
    expect(JSON.parse(modal.dataset.box)).toBeNull()
  })
})
