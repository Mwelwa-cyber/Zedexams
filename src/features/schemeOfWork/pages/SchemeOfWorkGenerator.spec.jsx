import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), actions: [], run: vi.fn(), curr: {}, toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

vi.mock('../../../contexts/AuthContext', () => {
  const auth = { currentUser: { uid: 't1' }, userProfile: { displayName: 'Ms Banda' }, isAdmin: false }
  return { useAuth: () => auth }
})
vi.mock('../../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => ({ settings: { featureFlags: {} } }) }))
vi.mock('../../../hooks/useGenerationGate', () => ({ useGenerationGate: () => ({ ensureCanGenerate: () => true }) }))
vi.mock('../../../utils/teacherTools', () => ({ generateSchemeOfWork: vi.fn(), TEACHER_LANGUAGES: [], SCHEME_TERMS: [{ value: 1, label: 'Term 1' }] }))
vi.mock('../../../utils/teacherLibraryService', () => ({
  attachLibraryToGeneration: vi.fn(async () => {}),
  isFreePlanTeacher: () => false,
  listMyGenerations: vi.fn(async () => []),
  titleForGeneration: () => 'Timetable',
  getGeneration: h.get,
  updateGenerationContent: h.update,
}))
vi.mock('../../../utils/schoolProfileService', () => ({ getSchoolProfile: vi.fn(async () => null) }))
vi.mock('../../../shared/hooks/useSubjectTopics', () => ({ useSubjectTopics: () => ({ topics: [], loading: false }) }))
vi.mock('../../../shared/components/StudioCurriculumSelector', () => ({
  default: ({ onChange }) => <button type="button" onClick={() => onChange(h.curr)}>Pick the class</button>,
}))
vi.mock('../../../shared/components/StudioAssignmentChangeNotice', () => ({ default: () => null }))
vi.mock('../../../shared/components/DraftRecoveryPrompt', () => ({ default: () => null }))
vi.mock('../../../shared/components/DraftStatusIndicator', () => ({ default: () => null }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => h.toast }))
vi.mock('../../../hooks/draft/useStudioInputDraft', () => ({ useStudioInputDraft: () => ({ status: 'idle', clear: async () => {}, flush: () => {} }) }))
vi.mock('../../../hooks/useAiOperationLock', () => ({ useAiOperationLock: () => ({ run: h.run }) }))
vi.mock('../../studioFeedback', () => ({ noteStudioItemMade: vi.fn() }))
vi.mock('../../teacherPaywall', () => ({
  FreePreviewUpsell: () => null,
  StudioNextSteps: ({ actions }) => { h.actions = actions; return null },
}))
vi.mock('../../../engines/payment-engine/teacherDownloads', () => ({ requireTeacherDownload: () => true }))

const { default: SchemeOfWorkGenerator } = await import('./SchemeOfWorkGenerator')

const week = (n) => ({
  week: n, topic: `Topic ${n}`, subtopic: `5.${n}.1 First 5.${n}.2 Second`, specificCompetences: ['c'],
  learningActivities: ['a'], expectedStandard: '', methods: [], tlAids: [], references: '',
})
const SAVED = {
  id: 'g1', ownerUid: 't1', tool: 'scheme_of_work', status: 'complete',
  inputs: { grade: 'G5', subject: 'integrated_science', term: 1, year: 2027 },
  output: { schemaVersion: '2.0', header: { grade: 'Grade 5', subject: 'Integrated Science', term: 1, year: 2027, curriculum: 'cbc' }, weeks: [week(1), week(2), week(3)] },
}
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
async function open() {
  const view = render(<MemoryRouter initialEntries={['/s?gen=g1']}><SchemeOfWorkGenerator /></MemoryRouter>)
  await settle()
  return view
}
const topic = () => screen.getByLabelText('TOPIC')

describe('SchemeOfWorkGenerator, with a saved scheme open', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-01-20T06:00:00Z') })
    h.get.mockReset().mockResolvedValue(SAVED)
    h.update.mockReset().mockImplementation(async (id) => id)
    Object.values(h.toast).forEach((fn) => fn.mockReset())
  })
  afterEach(() => vi.useRealTimers())

  it('folds the settings to one line and opens the week school is in', async () => {
    const { container } = await open()
    expect(screen.getByText('Grade 5, Integrated Science, Term 1 2027')).toBeInTheDocument()
    expect(container.querySelector('form')).not.toBeVisible()
    expect(topic()).toHaveValue('Topic 2')
    fireEvent.click(screen.getByRole('button', { name: 'Change and make a new one' }))
    expect(container.querySelector('form')).toBeVisible()
  })

  it('saves an edit by itself, over the same scheme, with one edit note', async () => {
    await open()
    expect(screen.getByText('Saved in My Library.', { selector: '[role="status"]' })).toBeInTheDocument()
    fireEvent.change(topic(), { target: { value: 'Plants' } })
    await settle(3000)
    fireEvent.change(topic(), { target: { value: 'Plants and animals' } })
    await settle(3000)
    expect(h.update).toHaveBeenCalledTimes(2)
    const [id, { output }] = h.update.mock.calls[1]
    expect(id).toBe('g1')
    expect(output.weeks.map((w) => w.topic)).toEqual(['Topic 1', 'Plants and animals', 'Topic 3'])
    expect(output.meta.editCount).toBe(1)
  })

  it('sends the last words when the teacher leaves before the save', async () => {
    const { unmount } = await open()
    fireEvent.change(topic(), { target: { value: 'Soil' } })
    unmount()
    expect(h.update.mock.calls[0][1].output.weeks[1].topic).toBe('Soil')
  })

  it('says a change is not saved, and asks before leaving it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    h.update.mockRejectedValue(new Error('Could not save your changes.'))
    await open()
    fireEvent.change(topic(), { target: { value: 'Soil' } })
    await settle(3000)
    expect(screen.getByText(/Not saved yet. Check your connection/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Make another/ }))
    expect(screen.getByText('Your last changes are not saved')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }))
    expect(topic()).toHaveValue('Soil')
  })

  it("links to this week's lesson with its first sub-topic", async () => {
    await open()
    const lesson = h.actions.find((a) => a.key === 'lesson')
    expect(lesson.label).toBe('Prepare Week 2 lessons')
    expect(Object.fromEntries(new URLSearchParams(lesson.to.split('?')[1])))
      .toMatchObject({ topic: 'Topic 2', subtopic: '5.2.1 First', term: '1', week: '2' })
    expect(screen.getByRole('link', { name: 'Open it' })).toHaveAttribute('href', '/teacher/library/g1')
    expect(document.body.textContent).not.toMatch(/generation/i)
  })

  it('says so when the scheme could not be opened', async () => {
    h.get.mockResolvedValue(null)
    await open()
    expect(screen.getByRole('alert')).toHaveTextContent('We could not open that scheme')
    expect(screen.getByRole('link', { name: 'Open My Library' })).toHaveAttribute('href', '/teacher/library?type=schemes_of_work')
  })
})

describe('SchemeOfWorkGenerator, choosing the look of an OBC scheme', () => {
  const OBC = { curriculumMode: 'obc', curriculum: 'previous', grade: 'G11', subject: 'mathematics', subjectLabel: 'Mathematics' }
  const look = (name) => screen.queryByRole('radio', { name })
  const start = (curr) => {
    h.curr = curr
    const view = render(<MemoryRouter><SchemeOfWorkGenerator /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Pick the class' }))
    return view
  }
  const inputsSent = async () => {
    fireEvent.click(screen.getByRole('button', { name: /Generate Scheme of Work/ }))
    await act(async () => {})
    const { generateSchemeOfWork } = await import('../../../utils/teacherTools')
    generateSchemeOfWork.mockResolvedValue({ ok: true })
    await h.run.mock.calls.at(-1)[0].action('key')
    return generateSchemeOfWork.mock.calls.at(-1)[0]
  }
  beforeEach(() => {
    window.localStorage.clear()
    h.run.mockReset().mockResolvedValue({ reason: 'locked' })
  })

  it('starts on the look there has always been, and remembers the last choice', async () => {
    const first = start(OBC)
    expect(look('Standard')).toBeChecked()
    expect((await inputsSent()).obcLayout).toBe('plain')
    first.unmount()

    const second = start(OBC)
    fireEvent.click(look('With Knowledge, Skills and Values'))
    expect(screen.getByText('OBC Scheme with Knowledge, Skills and Values')).toBeInTheDocument()
    second.unmount()

    start(OBC)
    expect(look('With Knowledge, Skills and Values')).toBeChecked()
    expect((await inputsSent()).obcLayout).toBe('content')
  })

  it('has one look for a CBC scheme', async () => {
    start({ ...OBC, curriculumMode: 'cbc', curriculum: 'cbc', grade: 'G5' })
    expect(look('With Knowledge, Skills and Values')).toBeNull()
    expect(await inputsSent()).not.toHaveProperty('obcLayout')
  })
})
