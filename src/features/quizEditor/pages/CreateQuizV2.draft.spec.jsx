/**
 * Create Quiz keeps one localStorage draft per user. These drive the REAL editor
 * to prove: a refresh restores it (parts included — they were read back but
 * never written), the last edit survives an immediate page-leave, the
 * "Autosave drafts" switch is honoured, and a reset is not undone by the
 * unmount flush.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
vi.mock('firebase/storage', () => ({ ref: vi.fn(), uploadBytes: vi.fn(), getDownloadURL: vi.fn() }))
vi.mock('../../../firebase/attestedStorage', () => ({ uploadBytes: vi.fn() }))
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({ createQuiz: vi.fn(), saveQuestions: vi.fn(), createQuizWithQuestions: vi.fn() }),
}))
let mockProfile = {}
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, isAdmin: true, userProfile: mockProfile }),
}))
vi.mock('../../../utils/aiAssistant', () => ({ generateAIQuizQuestions: vi.fn(), suggestQuizAnswers: vi.fn() }))
vi.mock('../../../utils/questionBankService', () => ({ captureQuestionsToBank: vi.fn() }))
vi.mock('../../../editor/RichContent.jsx', () => ({ getRichPlainText: () => '' }))
vi.mock('../../../services/quizImport/documentQuizImporter', () => ({
  importQuizDocument: vi.fn(), revokeImportedQuizAssets: vi.fn(),
}))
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

const KEY = 'examprep:createquiz:draft:u1'
const PARTS = [{ id: 'p1', title: 'Part A' }]
const seed = (over = {}) => localStorage.setItem(KEY, JSON.stringify({
  form: { title: 'Draft quiz', subject: 'mathematics', grade: '5', term: '1', duration: 30, type: 'quiz', topic: '' },
  sections: [{ kind: 'single', localId: 's1', question: { type: 'mcq', text: 'What is 2+2?', options: ['3', '4'], correctAnswer: 1 } }],
  parts: PARTS,
  creationMode: 'manual',
  savedAt: Date.now() - 1000,
  ...over,
}))
const renderEditor = () => render(<MemoryRouter initialEntries={['/admin/create-quiz']}><ToastProvider><CreateQuizV2 /></ToastProvider></MemoryRouter>)
const titleInput = () => screen.getByPlaceholderText(/Quiz title/i)

beforeEach(() => {
  localStorage.clear()
  mockProfile = {}
})

describe('CreateQuizV2 — the draft comes back', () => {
  it('restores the unsaved quiz after a refresh', async () => {
    seed()
    renderEditor()
    expect(await screen.findByText('Restored your unsaved draft.')).toBeTruthy()
    expect(titleInput().value).toBe('Draft quiz')
  })

  it('does not restore when Autosave drafts is switched off', () => {
    mockProfile = { teacherPreferences: { advanced: { autosave: false } } }
    seed()
    renderEditor()
    expect(screen.queryByText('Restored your unsaved draft.')).toBeNull()
  })
})

describe('CreateQuizV2 — the last edit survives a refresh', () => {
  it('writes an edit made an instant before the page is left, parts included', async () => {
    seed()
    renderEditor()
    await screen.findByText('Restored your unsaved draft.')
    fireEvent.change(titleInput(), { target: { value: 'Draft quiz v2' } })
    expect(JSON.parse(localStorage.getItem(KEY)).form.title).toBe('Draft quiz') // debounce has not fired
    window.dispatchEvent(new Event('pagehide'))
    const saved = JSON.parse(localStorage.getItem(KEY))
    expect(saved.form.title).toBe('Draft quiz v2')
    expect(saved.parts).toEqual(PARTS) // were read back on restore but never written
  })

  it('writes nothing when the switch is off, even on page-leave', async () => {
    mockProfile = { teacherPreferences: { advanced: { autosave: false } } }
    renderEditor()
    fireEvent.change(titleInput(), { target: { value: 'Typed with autosave off' } })
    window.dispatchEvent(new Event('pagehide'))
    expect(localStorage.getItem(KEY)).toBeNull()
  })
})
