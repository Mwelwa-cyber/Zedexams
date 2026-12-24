/**
 * Cropping an answer option's picture from the source paper. The page and the
 * rules are real; the sections editor and the crop modal are stand-ins that
 * expose what the page hands them.
 *
 * NOT covered here: the finished upload (it compresses through a canvas,
 * which jsdom does not have). The test stops at the point the option is
 * marked as uploading, which is where a picked file and a crop join the same
 * path. The start-page and start-box rules are pinned by the plain-node test
 * lib/paperCropDefaults.test.js.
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

const mockGetPageImage = vi.fn()
vi.mock('../lib/paperPageProvider.js', () => ({
  createPaperPageProvider: () => ({
    getPageImage: mockGetPageImage,
    getPageCount: () => Promise.resolve(12),
    dispose: () => {},
  }),
}))

const mockAssertFileSignature = vi.fn()
vi.mock('../../../utils/fileSignature', () => ({
  assertFileSignature: (...args) => mockAssertFileSignature(...args),
}))

// Stand-in editor: a crop button per option of each standalone question, and
// which option (if any) the page has marked as uploading.
vi.mock('../components/QuizSectionsEditor', () => ({
  default: ({ sections, onStandaloneOptionCropFromPage }) => (
    <div>
      {sections.map((section, index) => (
        section.kind === 'standalone' ? (
          <div
            key={section.id}
            data-testid={`question-${index + 1}`}
            data-uploading-option={String(section.question.optionImageUploadingIndex ?? '')}
            data-figure-page={String(section.question.figureMeta?.sourcePage ?? '')}
          >
            {onStandaloneOptionCropFromPage
              ? section.question.options.map((_, optionIndex) => (
                  <button
                    key={optionIndex}
                    type="button"
                    onClick={() => onStandaloneOptionCropFromPage(index, optionIndex, section.question)}
                  >
                    crop question {index + 1} option {optionIndex + 1}
                  </button>
                ))
              : <span>no option crop</span>}
          </div>
        ) : null
      ))}
    </div>
  ),
}))
// Stand-in modal: prints the page and box it was opened with, and can finish
// a crop of a fixed region.
const DRAWN = { x: 0.1, y: 0.5, w: 0.2, h: 0.15 }
vi.mock('../components/ImageCropModal', () => ({
  default: ({ initialBox, pageNumber, onNextPage, onCropped }) => (
    <div data-testid="crop-modal" data-page={pageNumber} data-box={JSON.stringify(initialBox)}>
      <button type="button" onClick={onNextPage}>next page</button>
      <button
        type="button"
        onClick={() => onCropped(new Blob(['png'], { type: 'image/png' }), { x: 0.1, y: 0.5, w: 0.2, h: 0.15 })}
      >
        finish crop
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

import { padAndClampBox } from '../lib/paperCropDefaults'

const BOX = { x: 0.2, y: 0.4, w: 0.5, h: 0.25 }
const question = (id, extra = {}) => ({
  id, type: 'mcq', text: `Question ${id}`, options: ['1', '2', '3', '4'], correctAnswer: 0, marks: 1, ...extra,
})

async function openEditor(questions, quiz = {}) {
  mockGetQuizById.mockResolvedValue({
    id: 'quiz-1', title: 'Paper quiz', createdBy: 'owner-1', subject: 'Science', grade: '7',
    status: 'draft', linkedPaperId: 'paper-1', ...quiz,
  })
  mockGetQuestions.mockResolvedValue(questions.map((q, order) => ({ ...q, order })))
  render(<MemoryRouter><ToastProvider><EditQuizV2 /></ToastProvider></MemoryRouter>)
  await screen.findByText('Edit quiz')
}

const modalBox = () => JSON.parse(screen.getByTestId('crop-modal').dataset.box)
const near = (a, b) => ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) < 1e-9)

async function cropOption(questionNumber, optionNumber) {
  fireEvent.click(screen.getByRole('button', { name: `crop question ${questionNumber} option ${optionNumber}` }))
  return screen.findByTestId('crop-modal')
}

beforeEach(() => {
  vi.clearAllMocks()
  mockGetPageImage.mockImplementation(page => Promise.resolve(`blob:page-${page}`))
  mockAssertFileSignature.mockResolvedValue(undefined)
  // jsdom has no object URLs; the picture then never finishes loading, so the
  // option stays marked as uploading for the assertions below.
  URL.createObjectURL = vi.fn(() => 'blob:cropped')
  URL.revokeObjectURL = vi.fn()
})

describe("EditQuizV2 — cropping an option's picture from the paper", () => {
  it("opens on the question's recorded page, on the region of its own picture", async () => {
    await openEditor([question('q1', { figureMeta: { sourcePage: 6, box: BOX } })])
    const modal = await cropOption(1, 2)
    expect(mockGetPageImage).toHaveBeenCalledWith(6)
    expect(modal.dataset.page).toBe('6')
    expect(modalBox()).toEqual(BOX)
  })

  it('sends the crop down the option upload for the option that asked', async () => {
    await openEditor([question('q1', { figureMeta: { sourcePage: 6, box: BOX } })])
    await cropOption(1, 3)
    fireEvent.click(screen.getByRole('button', { name: 'finish crop' }))
    await waitFor(() => expect(screen.getByTestId('question-1').dataset.uploadingOption).toBe('2'))
    expect(screen.queryByTestId('crop-modal')).toBeNull()
    const file = mockAssertFileSignature.mock.calls[0][0]
    expect(file).toBeInstanceOf(File)
    expect(file.type).toBe('image/png')
    // The question's own picture region is not replaced by the option's.
    expect(screen.getByTestId('question-1').dataset.figurePage).toBe('6')
  })

  it('starts the next option of the same question where the last one was drawn', async () => {
    await openEditor([question('q1'), question('q2')])
    await cropOption(1, 1)
    expect(modalBox()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'next page' }))
    await screen.findByText((_, node) => node?.dataset?.testid === 'crop-modal' && node.dataset.page === '2')
    fireEvent.click(screen.getByRole('button', { name: 'finish crop' }))
    await waitFor(() => expect(screen.queryByTestId('crop-modal')).toBeNull())

    const modal = await cropOption(1, 2)
    expect(modal.dataset.page).toBe('2')
    // The modal pads the box it is given; padded, it is the drawn region.
    expect(near(padAndClampBox(modalBox()), DRAWN)).toBe(true)
  })

  it('does not carry that region over to another question', async () => {
    await openEditor([question('q1'), question('q2')])
    await cropOption(1, 1)
    fireEvent.click(screen.getByRole('button', { name: 'finish crop' }))
    await waitFor(() => expect(screen.queryByTestId('crop-modal')).toBeNull())

    const modal = await cropOption(2, 1)
    // Same page (the one last cropped from), but the centred default box.
    expect(modal.dataset.page).toBe('1')
    expect(modalBox()).toBeNull()
  })

  it('keeps the option as the target when the admin turns the page', async () => {
    await openEditor([question('q1')])
    await cropOption(1, 4)
    fireEvent.click(screen.getByRole('button', { name: 'next page' }))
    await screen.findByText((_, node) => node?.dataset?.testid === 'crop-modal' && node.dataset.page === '2')
    fireEvent.click(screen.getByRole('button', { name: 'finish crop' }))
    await waitFor(() => expect(screen.getByTestId('question-1').dataset.uploadingOption).toBe('3'))
  })

  it('is not offered on a quiz with no linked paper', async () => {
    await openEditor([question('q1')], { linkedPaperId: null })
    expect(screen.getByText('no option crop')).toBeInTheDocument()
  })
})
