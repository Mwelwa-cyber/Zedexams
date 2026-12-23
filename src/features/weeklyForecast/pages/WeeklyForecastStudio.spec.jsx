import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { getTermWeeks } from '../../../utils/moeCalendar'

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  list: vi.fn(),
  draft: { opts: null },
  selector: { value: null, onChange: null },
}))
vi.mock('../../../contexts/AuthContext', () => {
  const auth = { currentUser: { uid: 't1' }, userProfile: { displayName: 'Ms Banda' }, isAdmin: false }
  return { useAuth: () => auth }
})
vi.mock('../../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => ({ settings: { featureFlags: {} } }) }))
vi.mock('../../studioFeedback', () => ({ noteStudioItemMade: vi.fn() }))
vi.mock('../../teacherPaywall', () => ({ StudioNextSteps: () => null }))
vi.mock('../../../utils/teacherTools', () => ({
  TEACHER_SUBJECTS: [{ value: 'mathematics', label: 'Mathematics' }],
  getTermModuleOutline: vi.fn(),
}))
vi.mock('../../../utils/syllabusKbService', () => ({ listAllSyllabusTopics: vi.fn(async () => []) }))
vi.mock('../../../utils/forecastResourceSuggest', () => ({ suggestForecastResources: vi.fn() }))
vi.mock('../../../engines/payment-engine/teacherDownloads', () => ({ requireTeacherDownload: () => true }))
vi.mock('../../../utils/teacherLibraryService', () => ({
  listMyGenerations: mocks.list,
  titleForGeneration: () => 'Saved scheme',
  saveWeeklyForecastGeneration: mocks.save,
  isFreePlanTeacher: () => false,
}))
vi.mock('../../../shared/components/StudioCurriculumSelector', () => ({
  default: ({ value, onChange }) => {
    mocks.selector.value = value
    mocks.selector.onChange = onChange
    return null
  },
}))
vi.mock('../../../shared/components/StudioAssignmentChangeNotice', () => ({ default: () => null }))
vi.mock('../../../shared/components/DraftRecoveryPrompt', () => ({ default: () => null }))
vi.mock('../../../shared/components/DraftStatusIndicator', () => ({ default: () => null }))
vi.mock('../../../shared/components/Toast', () => {
  const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
  return { useToast: () => toast }
})
vi.mock('../../../hooks/draft/useDraftManager', () => ({
  useDraftManager: (opts) => {
    mocks.draft.opts = opts
    return { status: 'idle', flush: vi.fn(), clear: async () => {} }
  },
}))

const { default: WeeklyForecastStudio } = await import('./WeeklyForecastStudio')

const DRAFT = {
  header: { term: 1, weekNumber: 1 },
  days: [{ day: 'Monday', topic: 'Sets', subtopic: '', specificCompetence: '', learningActivities: [], expectedStandard: '', resources: [], remarks: '' }],
  generationId: 'lib1',
  grade: 'G4',
  subjectLabel: 'Mathematics',
  curriculum: 'obc',
}
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
async function open() {
  render(<MemoryRouter><WeeklyForecastStudio /></MemoryRouter>)
  await settle()
}
const restore = async (draft = DRAFT) => {
  act(() => mocks.draft.opts.onRestore(draft))
  await settle()
}
const pick = (payload) => act(() => mocks.selector.onChange(payload))
const OBC_G4 = { curriculum: 'previous', grade: 'G4', subject: 'mathematics', subjectLabel: 'Mathematics' }

describe('WeeklyForecastStudio', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mocks.save.mockReset().mockResolvedValue('lib1')
    mocks.list.mockReset().mockResolvedValue([])
  })
  afterEach(() => vi.useRealTimers())

  it('brings an OBC draft back as OBC and re-seeds the selector to match', async () => {
    await open()
    await restore()
    expect(mocks.selector.value).toMatchObject({ curriculumMode: 'previous', gradeLabel: 'Grade 4' })
    expect(mocks.draft.opts.state.curriculum).toBe('obc')
  })

  it('saves a change of class on its own, but not the selector reporting the restored one', async () => {
    await open()
    await restore()
    pick(OBC_G4)
    await settle(5000)
    expect(mocks.save).not.toHaveBeenCalled()

    pick({ ...OBC_G4, grade: 'G5' })
    await settle(5000)
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(mocks.save.mock.calls[0][0].artifact.header.grade).toBe('G5')
  })

  it('saves again when the forecast changed while a save was running', async () => {
    let finish
    mocks.save.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    await open()
    await restore()
    pick({ ...OBC_G4, grade: 'G5' })
    await settle(3000)
    pick({ ...OBC_G4, grade: 'G6' })
    await act(async () => { finish('lib1') })
    await settle(3000)
    expect(mocks.save).toHaveBeenCalledTimes(2)
    expect(mocks.save.mock.calls[1][0].artifact.header.grade).toBe('G6')
  })

  it("prints the dates of the scheme's own week, not the week the form opened on", async () => {
    mocks.list.mockImplementation(async ({ tool }) => (tool === 'scheme_of_work' ? [{
      id: 's1',
      inputs: { grade: 'G4', subject: 'mathematics', term: 3 },
      output: { header: { term: 3, subject: 'Mathematics' }, weeks: [{ week: 4, topic: 'Sets' }] },
    }] : []))
    await open()
    fireEvent.change(screen.getByDisplayValue('Choose a scheme…'), { target: { value: 's1' } })
    fireEvent.change(screen.getByDisplayValue('Choose a week…'), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: /Build the week/ }))
    await settle()
    const { header } = mocks.draft.opts.state
    const week = getTermWeeks(Number(header.year), 3).find((w) => w.weekNumber === 4)
    expect(header).toMatchObject({ term: 3, weekNumber: 4, weekBeginning: week.beginningLabel, weekEnding: week.endingLabel })
  })
})
