import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import SbaSecondaryStudio from './SbaSecondaryStudio.jsx'
import { getSecondarySubject } from '../../../config/sbaSecondary'

// UI-level guarantees for the secondary studio: the plan comes from the shared
// spec, the marks budget is reported as numbers, a Zambian-language subject
// cannot be generated without a language, and the generate path carries a
// client-minted idempotency key and fires exactly once on a double-submit.
// useAiOperationLock and the shared spec run for real; everything that touches
// Firebase or a document builder is mocked.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

vi.mock('../../../utils/teacherTools', () => ({ generateSecondarySbaTask: vi.fn() }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'test-uid' }, userProfile: { teacherPlan: 'pro' }, isAdmin: false }),
}))
const teaching = vi.hoisted(() => ({ value: { loading: false, profile: {}, assignments: [], context: {} } }))
vi.mock('../../teacherSettings', () => ({ useTeachingProfile: () => teaching.value }))
vi.mock('../../../hooks/useGenerationGate', () => ({
  useGenerationGate: () => ({ ensureCanGenerate: () => true }),
}))
vi.mock('../../../utils/teacherLibraryService', () => ({
  attachLibraryToGeneration: vi.fn(() => Promise.resolve()),
  isFreePlanTeacher: () => false,
  getGeneration: vi.fn(() => Promise.resolve(null)),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/LiveGenerationCanvas', () => ({ default: () => null }))
vi.mock('../components/SbaTaskView', () => ({ default: () => null }))
vi.mock('../../../shared/components/StudioPageHeader', () => ({ default: () => null }))
vi.mock('../../../shared/components/StudioOutputBoundary', () => ({ default: ({ children }) => children }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ error: vi.fn() }) }))
vi.mock('../../../engines/export-engine/sbaTaskToDocx', () => ({ downloadSbaTaskDocx: vi.fn() }))
vi.mock('../../../engines/export-engine/sbaTaskToPdf', () => ({ downloadSbaTaskPdf: vi.fn() }))

const renderStudio = () => render(<MemoryRouter><SbaSecondaryStudio /></MemoryRouter>)
const generateButton = () => screen.getByRole('button', { name: /Generate SBA task/i })

beforeEach(() => vi.clearAllMocks())
afterEach(() => { sessionStorage.clear(); localStorage.clear() })

describe('SbaSecondaryStudio', () => {
  it('starts on the Form and subject in the Teaching Profile', () => {
    teaching.value = {
      loading: false, profile: {}, context: { termNumber: 2 },
      assignments: [{ id: 'a', isActive: true, grade: 'G10', subject: 'literature_in_english', curriculumType: 'cbc' }],
    }
    renderStudio()
    expect(screen.getByLabelText('Form')).toHaveValue('F3')
    expect(screen.getByLabelText('Subject')).toHaveValue('literature_english')
    teaching.value = { loading: false, profile: {}, assignments: [], context: {} }
  })

  it('shows the scheme\'s plan for English Form 2, read from the shared spec', () => {
    const f2 = getSecondarySubject('english').forms.F2
    renderStudio()
    expect(screen.getAllByLabelText(/^Marks for task \d+$/)).toHaveLength(f2.tasks)
    expect(screen.getByRole('status').textContent).toContain(`Marks add up to ${f2.marks}`)
  })

  it('reports an edited budget as marks over or short, not a boolean', () => {
    renderStudio()
    const first = screen.getByLabelText('Marks for task 1')
    fireEvent.change(first, { target: { value: String(Number(first.value) + 4) } })
    expect(screen.getByRole('status').textContent).toMatch(/4 marks over/)
  })

  it('keeps the plan\'s marks after a refresh, and after a look at another Form', () => {
    const { unmount } = renderStudio()
    const marks = (n) => screen.getByLabelText(`Marks for task ${n}`)
    fireEvent.change(marks(1), { target: { value: '21' } })
    fireEvent.change(marks(2), { target: { value: '13' } })
    fireEvent.change(screen.getByLabelText('Form'), { target: { value: 'F3' } })
    expect(marks(1)).not.toHaveValue(21)
    fireEvent.change(screen.getByLabelText('Form'), { target: { value: 'F2' } })
    expect(marks(1)).toHaveValue(21)
    unmount()
    renderStudio()
    expect(marks(1)).toHaveValue(21)
    expect(marks(2)).toHaveValue(13)
    expect(screen.getByLabelText('Marks for this task')).toHaveValue(21)
  })

  it('switching Form re-seeds the plan from the new form\'s figures', () => {
    renderStudio()
    fireEvent.change(screen.getByLabelText('Form'), { target: { value: 'F3' } })
    expect(screen.getAllByLabelText(/^Marks for task \d+$/).length).toBeGreaterThan(0)
    expect(screen.getByRole('status').textContent).toMatch(/Marks add up to/)
  })

  it('a Zambian-language subject cannot generate until a language is chosen', () => {
    renderStudio()
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'zambian_languages' } })
    expect(generateButton().disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Zambian language'), { target: { value: 'icibemba' } })
    expect(generateButton().disabled).toBe(false)
  })

  it('sends the request with a client-minted idempotency key', async () => {
    const { generateSecondarySbaTask } = await import('../../../utils/teacherTools')
    generateSecondarySbaTask.mockResolvedValue({
      ok: true, data: { task: { header: {} }, generationId: 'g1', usage: null, warning: '' },
    })
    renderStudio()
    await act(async () => { fireEvent.click(generateButton()) })
    expect(generateSecondarySbaTask).toHaveBeenCalledTimes(1)
    const p = generateSecondarySbaTask.mock.calls[0][0]
    expect(p.idempotencyKey).toMatch(UUID_RE)
    expect(p.subject).toBe('english')
    expect(p.form).toBe('F2')
    expect(p.marks).toBeGreaterThan(0)
  })

  it('a synchronous double-submit makes exactly one call', async () => {
    const { generateSecondarySbaTask } = await import('../../../utils/teacherTools')
    generateSecondarySbaTask.mockImplementation(() => new Promise(() => {}))
    renderStudio()
    await act(async () => {
      fireEvent.click(generateButton())
      fireEvent.click(generateButton())
    })
    expect(generateSecondarySbaTask).toHaveBeenCalledTimes(1)
  })

  it('names a reopened task after the task, not after the form', async () => {
    const { getGeneration } = await import('../../../utils/teacherLibraryService')
    const { downloadSbaTaskDocx } = await import('../../../engines/export-engine/sbaTaskToDocx')
    getGeneration.mockResolvedValue({
      id: 'gen-9', tool: 'sba_task', status: 'complete',
      inputs: { form: 'F3', subject: 'french' },
      output: { header: { title: 'T', taskType: 'Dialogue', grade: 'Form 3', subject: 'French' } },
    })
    render(<MemoryRouter initialEntries={['/?gen=gen-9']}><SbaSecondaryStudio /></MemoryRouter>)
    const button = (await screen.findAllByRole('button', { name: /docx|word/i }))[0]
    await act(async () => { fireEvent.click(button) })
    expect(downloadSbaTaskDocx.mock.calls[0][1]).toMatch(/^Form 3 French Language SBA Task/)
  })
})
