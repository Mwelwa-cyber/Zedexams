/**
 * "Question removed. Undo" on the Create Quiz page. The page, the undo hook
 * and the bar are real; the sections editor is a stand-in listing the cards.
 * A new quiz has nothing saved yet, so there is no deletion queue here — the
 * test is that the card comes back where it was. The rules are pinned by
 * lib/removeUndo.test.js and the saved-quiz side by EditQuizV2.undoRemove.spec.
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
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, isAdmin: true, userProfile: {} }),
}))
vi.mock('../../../utils/aiAssistant', () => ({ generateAIQuizQuestions: vi.fn(), suggestQuizAnswers: vi.fn() }))
vi.mock('../../../utils/questionBankService', () => ({ captureQuestionsToBank: vi.fn() }))
vi.mock('../../../editor/RichContent.jsx', () => ({ getRichPlainText: () => '' }))
vi.mock('../../../services/quizImport/documentQuizImporter', () => ({
  importQuizDocument: vi.fn(), revokeImportedQuizAssets: vi.fn(),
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
vi.mock('../../../shared/components/AiGenerationProgress', () => ({ default: () => null }))

vi.mock('../components/QuizSectionsEditor', () => ({
  default: ({ sections, onAddManyStandalone, onStandaloneRemove }) => (
    <div>
      <ol data-testid="cards">
        {sections.map((section, index) => (
          <li key={section.id} data-card={section.id}>
            <button type="button" onClick={() => onStandaloneRemove(index)}>remove card {index + 1}</button>
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => onAddManyStandalone({ count: 3 })}>add three</button>
    </div>
  ),
}))

import CreateQuizV2 from './CreateQuizV2'

const cards = () => [...screen.getByTestId('cards').children].map(li => li.getAttribute('data-card'))
const click = name => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  localStorage.clear()
})

describe('CreateQuizV2 — undo removing a question', () => {
  it('puts a removed question back in place', () => {
    render(<MemoryRouter initialEntries={['/admin/create-quiz']}><ToastProvider><CreateQuizV2 /></ToastProvider></MemoryRouter>)
    click('add three')
    const before = cards()
    expect(before).toHaveLength(3)

    click('remove card 2')
    expect(cards()).toEqual([before[0], before[2]])
    expect(screen.getByRole('status')).toHaveTextContent('Question 2 removed.')

    click('Undo')
    expect(cards()).toEqual(before)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
