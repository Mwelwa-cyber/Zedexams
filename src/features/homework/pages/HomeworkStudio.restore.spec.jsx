import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import HomeworkStudio from './HomeworkStudio.jsx'

// A refresh must not strand a finished result. The generation id rides in the
// URL (?gen=), and a page that loads with one shows that generation as DONE
// rather than an empty form. Scaffolding mirrors HomeworkStudio.spec.jsx; the
// view is replaced by a marker so the test asserts WHICH document is on screen.

vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }) }))
vi.mock('../../../utils/teacherTools', () => ({
  generateHomework: vi.fn(),
  TEACHER_LANGUAGES: [{ value: 'english', label: 'English' }],
  CURRICULUM_TERMS: [{ value: '1', label: 'Term 1' }],
  TOTAL_LESSONS_OPTIONS: [{ value: '', label: 'Any' }],
  LESSON_NUMBER_OPTIONS: [{ value: '', label: 'Any' }],
  LEARNING_ENVIRONMENT_OPTIONS: [{ value: '', label: 'Any' }],
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'test-uid' }, userProfile: {}, isAdmin: false }),
}))
vi.mock('../../../hooks/useGenerationGate', () => ({
  useGenerationGate: () => ({ ensureCanGenerate: () => true }),
}))
vi.mock('../../../utils/useFormDefaultsFromUrl', () => ({ useFormDefaultsFromUrl: () => ({}) }))
const getGeneration = vi.fn()
vi.mock('../../../utils/teacherLibraryService', () => ({
  attachLibraryToGeneration: vi.fn(() => Promise.resolve()),
  isFreePlanTeacher: () => false,
  getGeneration: (...a) => getGeneration(...a),
}))
vi.mock('../../../utils/questionBankService', () => ({ captureQuestionsToBank: vi.fn() }))
vi.mock('../../../hooks/draft/useStudioInputDraft', () => ({
  useStudioInputDraft: () => ({
    status: 'idle', savedAt: null, online: true, flush: vi.fn(), clear: vi.fn(() => Promise.resolve()),
  }),
}))
vi.mock('../../../shared/components/DraftStatusIndicator', () => ({ default: () => null }))
vi.mock('../../../shared/components/DraftRecoveryPrompt', () => ({ default: () => null }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/LiveGenerationCanvas', () => ({ default: () => null }))
vi.mock('../../../shared/components/StudioAssignmentChangeNotice', () => ({ default: () => null }))
vi.mock('../../../shared/hooks/useTeacherPlanContext', () => ({
  useTeacherPlanContext: () => ({ loading: false, suggestion: null }),
}))
vi.mock('../components/HomeworkView', () => ({
  default: ({ hw }) => <div data-testid="hw-view">{hw?.header?.topic}</div>,
}))
const VALID_CURR = {
  curriculumMode: 'cbc', grade: '4', subject: 'mathematics', subjectLabel: 'Mathematics',
  topic: 'Fractions', subtopic: 'Adding fractions', curriculum: 'cbc', framework: '2023',
}
vi.mock('../../../shared/components/StudioCurriculumSelector', () => ({
  default: ({ onChange }) => <button type="button" onClick={() => onChange(VALID_CURR)}>seed-curriculum</button>,
}))

function Probe() {
  const loc = useLocation()
  return <output data-testid="search">{loc.search}</output>
}
const renderAt = (url) => render(
  <MemoryRouter initialEntries={[url]}>
    <HomeworkStudio />
    <Probe />
  </MemoryRouter>,
)

beforeEach(() => { vi.clearAllMocks() })
afterEach(() => { sessionStorage.clear() })

describe('HomeworkStudio — the result survives a refresh', () => {
  it('shows the generation named in ?gen= instead of an empty form', async () => {
    getGeneration.mockResolvedValue({
      id: 'g1', tool: 'homework', status: 'complete', output: { header: { topic: 'Restored topic' } },
    })
    renderAt('/teacher/generate/homework?gen=g1')
    expect((await screen.findByTestId('hw-view')).textContent).toBe('Restored topic')
    expect(screen.queryByText('Ready to set homework')).toBeNull()
    expect(getGeneration).toHaveBeenCalledWith('g1')
  })

  it('a dead ?gen= falls back to the normal empty studio and leaves the URL clean', async () => {
    getGeneration.mockResolvedValue(null)
    renderAt('/teacher/generate/homework?gen=gone')
    await waitFor(() => expect(screen.getByTestId('search').textContent).toBe(''))
    expect(screen.queryByTestId('hw-view')).toBeNull()
  })

  it('generating writes the new id into the URL so a refresh can find it', async () => {
    const { generateHomework } = await import('../../../utils/teacherTools')
    generateHomework.mockResolvedValue({
      ok: true,
      data: { homework: { header: { topic: 'Fresh' } }, generationId: 'gen-42', usage: null, warning: '' },
    })
    renderAt('/teacher/generate/homework')
    fireEvent.click(screen.getByRole('button', { name: /seed-curriculum/i }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Generate Homework/i }))
    })
    await waitFor(() => expect(screen.getByTestId('search').textContent).toContain('gen=gen-42'))
    // …and the studio did not "restore" what it had just generated.
    expect(getGeneration).not.toHaveBeenCalled()
  })
})
