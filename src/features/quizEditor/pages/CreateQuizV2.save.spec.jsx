/**
 * Saving a new quiz, and the details row. The page is real; the database calls
 * and the sections editor are stand-ins.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

const { createQuiz, updateQuiz, updateQuizWithQuestions, uploadBytes, photo } = vi.hoisted(() => ({
  createQuiz: vi.fn(),
  updateQuiz: vi.fn(),
  updateQuizWithQuestions: vi.fn(),
  uploadBytes: vi.fn(),
  photo: { type: 'image/jpeg', size: 1000 },
}))
vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
vi.mock('firebase/storage', () => ({ ref: vi.fn(), uploadBytes: vi.fn(), getDownloadURL: vi.fn(async () => 'https://x.test/new.jpg') }))
vi.mock('../../../firebase/attestedStorage', () => ({ uploadBytes }))
vi.mock('../../../utils/fileSignature', () => ({ assertFileSignature: vi.fn(async () => {}) }))
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({ createQuiz, updateQuiz, updateQuizWithQuestions }),
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, isAdmin: true, userProfile: {} }),
}))
vi.mock('../../../utils/aiAssistant', () => ({ generateAIQuizQuestions: vi.fn(), suggestQuizAnswers: vi.fn() }))
vi.mock('../../../utils/questionBankService', () => ({ captureQuestionsToBank: vi.fn() }))
vi.mock('../../../editor/RichContent.jsx', () => ({ getRichPlainText: () => '' }))
vi.mock('../../../services/quizImport/documentQuizImporter', () => ({
  importQuizDocument: vi.fn(), revokeImportedQuizAssets: vi.fn(), QUIZ_DOCUMENT_ACCEPT: '.docx',
}))
vi.mock('../components/ImportQuizPanel', () => ({ default: () => null }))
vi.mock('../components/QuizSectionsEditor', () => ({
  default: ({ sections, onStandaloneChange, onStandaloneMove, onStandaloneImageUpload, onStandaloneOptionImageUpload }) => (
    <div>
      <output data-testid="answers">{sections.map(s => String(s.question.correctAnswer)).join('|')}</output>
      <output data-testid="pictures">{sections.map(s => `${s.id}=${s.question.imageUrl}`).join(' ')}</output>
      <button type="button" onClick={() => onStandaloneChange(0, 'text', 'Edited stem')}>edit</button>
      <button type="button" onClick={() => onStandaloneMove(0, 1)}>move first down</button>
      <button type="button" onClick={() => onStandaloneImageUpload(0, photo)}>picture for first</button>
      <button type="button" onClick={() => onStandaloneOptionImageUpload(0, 1, photo)}>option picture for first</button>
    </div>
  ),
}))
vi.mock('../components/QuizEditorPreviewPanel', () => ({ default: () => null }))
vi.mock('../components/QuizVerifyModal', () => ({
  default: ({ open, onPublish }) => (open ? <button type="button" onClick={onPublish}>quality check done</button> : null),
}))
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
vi.mock('../../../shared/components/AiGenerationProgress', () => ({ default: () => null }))

import CreateQuizV2 from './CreateQuizV2'
import { importQuizDocument } from '../../../services/quizImport/documentQuizImporter'


const KEY = 'examprep:createquiz:draft:u1'
const question = (n) => ({
  id: `s${n}`,
  kind: 'standalone',
  question: { localId: `l${n}`, type: 'mcq', text: `Stem ${n}`, options: ['1', '2', '3', '4'], correctAnswer: 0, marks: 1, imageUrl: '' },
})
const seedDraft = (form = {}) => localStorage.setItem(KEY, JSON.stringify({
  form: { title: 'Draft quiz', subject: 'Science', grade: '7', term: '1', duration: 30, type: 'quiz', topic: '', ...form },
  sections: [question(1), question(2)],
  parts: [],
  creationMode: 'manual',
  savedAt: Date.now() - 1000,
}))
const open = (url = '/admin/create-quiz') => render(<MemoryRouter initialEntries={[url]}><ToastProvider><CreateQuizV2 /></ToastProvider></MemoryRouter>)
const click = name => fireEvent.click(screen.getByRole('button', { name }))
const titleInput = () => screen.getByPlaceholderText(/Quiz title/i)

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  createQuiz.mockResolvedValue('quiz-1')
  updateQuiz.mockResolvedValue()
  updateQuizWithQuestions.mockImplementation(async (id, data, questions) => (
    questions.map(q => ({ localId: q.localId, id: q._id || `doc-${q.localId}` }))
  ))
})

const publish = () => { click('🚀 Publish quiz'); click('quality check done') }

describe('CreateQuizV2 — publishing', () => {
  it('goes through the quality check first', async () => {
    seedDraft()
    open()
    click('🚀 Publish quiz')
    expect(screen.getByText('quality check done')).toBeInTheDocument()
    await act(async () => { await new Promise(done => { setTimeout(done, 20) }) })
    expect(createQuiz).not.toHaveBeenCalled()
  })

  it('stores the questions while the quiz is a draft, and publishes last', async () => {
    seedDraft()
    open()
    publish()
    await waitFor(() => expect(updateQuiz).toHaveBeenCalled())
    expect(createQuiz.mock.calls[0][0]).toMatchObject({ isPublished: false, status: 'draft' })
    expect(updateQuizWithQuestions.mock.calls[0][1]).toMatchObject({ isPublished: false, status: 'draft' })
    expect(updateQuiz).toHaveBeenCalledWith('quiz-1', expect.objectContaining({ isPublished: true, status: 'published', quizType: 'practice' }))
    expect(updateQuizWithQuestions.mock.invocationCallOrder[0]).toBeLessThan(updateQuiz.mock.invocationCallOrder[0])
  })

  it('never publishes when the questions fail, and a retry finishes the same quiz', async () => {
    seedDraft()
    updateQuizWithQuestions.mockRejectedValueOnce(new Error('connection lost'))
    open()
    publish()
    await screen.findByText(/Failed to save/)
    expect(updateQuiz).not.toHaveBeenCalled()

    publish()
    await waitFor(() => expect(updateQuiz).toHaveBeenCalledTimes(1))
    expect(createQuiz).toHaveBeenCalledTimes(1)
  })

  it('does not store the questions twice when only the last step failed', async () => {
    seedDraft()
    updateQuiz.mockRejectedValueOnce(new Error('connection lost'))
    open()
    publish()
    await screen.findByText(/Failed to save/)
    publish()
    await waitFor(() => expect(updateQuiz).toHaveBeenCalledTimes(2))
    expect(updateQuizWithQuestions.mock.calls[1][2].map(q => q._id)).toEqual(['doc-l1', 'doc-l2'])
  })
})

describe('CreateQuizV2 — answers nobody chose', () => {
  it('opens an imported question with nothing ticked, and does not publish it', async () => {
    importQuizDocument.mockResolvedValue({
      quiz: { title: 'Paper', subject: 'Science', grade: '7' },
      sections: [{ ...question(1), question: { ...question(1).question, noAnswerFound: true } }, question(2)],
      importStatus: 'needs_review', warnings: [], summary: {},
    })
    open('/admin/quizzes/new?mode=import')
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'p.docx')] } })
    await waitFor(() => expect(screen.getByTestId('answers').textContent).toBe('|0'))
    click('🚀 Publish quiz')
    expect(screen.queryByText('quality check done')).toBeNull()
    click('💾 Save draft')
    await waitFor(() => expect(updateQuizWithQuestions).toHaveBeenCalled())
    expect(updateQuizWithQuestions.mock.calls[0][2].map(q => q.answerKnown)).toEqual([false, null])
  })

  it('is not published while a question has no answer', async () => {
    const stored = JSON.parse((seedDraft(), localStorage.getItem(KEY)))
    stored.sections[1].question.correctAnswer = ''
    localStorage.setItem(KEY, JSON.stringify(stored))
    open()
    click('🚀 Publish quiz')
    await act(async () => { await new Promise(done => { setTimeout(done, 50) }) })
    expect(createQuiz).not.toHaveBeenCalled()
    expect(updateQuiz).not.toHaveBeenCalled()
  })
})

describe('CreateQuizV2 — opened from a note', () => {
  const link = '/admin/create-quiz?title=Cells&subject=Science&grade=7'

  it('keeps the quiz the link asked for and offers the old draft', () => {
    seedDraft()
    open(link)
    expect(titleInput().value).toBe('Cells')
    window.dispatchEvent(new Event('pagehide'))
    expect(JSON.parse(localStorage.getItem(KEY)).form.title).toBe('Draft quiz')

    click('Open the unsaved quiz')
    expect(titleInput().value).toBe('Draft quiz')
    expect(screen.queryByRole('button', { name: 'Keep this new quiz' })).toBeNull()
  })

  it('autosaves the new quiz once it has been chosen', () => {
    seedDraft()
    open(link)
    click('Keep this new quiz')
    window.dispatchEvent(new Event('pagehide'))
    expect(JSON.parse(localStorage.getItem(KEY)).form.title).toBe('Cells')
  })
})

describe('CreateQuizV2 — quiz details', () => {
  it('lets a length be typed digit by digit', () => {
    open()
    const mins = screen.getByLabelText('Quiz length in minutes')
    for (const value of ['', '4', '45']) {
      fireEvent.change(mins, { target: { value } })
      expect(mins.value).toBe(value)
    }
    fireEvent.blur(mins)
    expect(mins.value).toBe('45')
    fireEvent.change(mins, { target: { value: '900' } })
    fireEvent.blur(mins)
    expect(mins.value).toBe('180')
  })

  it('shows that no grade is chosen instead of the first grade', () => {
    seedDraft({ grade: '' })
    open()
    const grade = screen.getByLabelText('Grade')
    expect(grade.value).toBe('')
    expect(grade.selectedOptions[0].textContent).toBe('Choose grade')
  })
})

describe('CreateQuizV2 — picture uploads', () => {
  let finishUpload
  beforeEach(() => {
    uploadBytes.mockImplementation(() => new Promise(resolve => { finishUpload = () => resolve({ ref: {} }) }))
    vi.stubGlobal('Image', class {
      width = 10
      height = 10
      set src(_) { queueMicrotask(() => this.onload()) }
    })
    URL.createObjectURL = () => 'blob:x'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage() {}, fillRect() {} })
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(new Blob(['x'])))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('puts the picture on the question it was picked for after the cards move', async () => {
    seedDraft()
    open()
    click('picture for first')
    await waitFor(() => expect(uploadBytes).toHaveBeenCalled())
    click('move first down')
    await act(async () => { finishUpload() })
    await waitFor(() => expect(screen.getByTestId('pictures').textContent).toBe('s2= s1=https://x.test/new.jpg'))
  })

  it('cannot be saved while an option picture is uploading', async () => {
    seedDraft()
    open()
    click('option picture for first')
    await waitFor(() => expect(uploadBytes).toHaveBeenCalled())
    for (const button of screen.getAllByRole('button', { name: 'Uploading…' })) expect(button).toBeDisabled()
    await act(async () => { finishUpload() })
    await waitFor(() => expect(screen.getByRole('button', { name: '🚀 Publish quiz' })).toBeEnabled())
  })
})
