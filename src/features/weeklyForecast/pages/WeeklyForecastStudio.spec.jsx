import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { getTermWeeks } from '../../../utils/moeCalendar'

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  list: vi.fn(),
  get: vi.fn(),
  steps: { actions: [] },
  ids: 0,
  clear: vi.fn(async () => {}),
  clearMatching: vi.fn(async () => {}),
  draft: { opts: null },
  selector: { value: null, onChange: null },
}))
vi.mock('../../../contexts/AuthContext', () => {
  const auth = { currentUser: { uid: 't1' }, userProfile: { displayName: 'Ms Banda' }, isAdmin: false }
  return { useAuth: () => auth }
})
vi.mock('../../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => ({ settings: { featureFlags: {} } }) }))
vi.mock('../../studioFeedback', () => ({ noteStudioItemMade: vi.fn() }))
vi.mock('../../teacherPaywall', () => ({ StudioNextSteps: ({ actions }) => { mocks.steps.actions = actions; return null } }))
vi.mock('../../../utils/teacherTools', () => ({
  TEACHER_SUBJECTS: [{ value: 'mathematics', label: 'Mathematics' }],
  getTermModuleOutline: vi.fn(),
}))
vi.mock('../../../utils/syllabusKbService', () => ({ listAllSyllabusTopics: vi.fn(async () => []) }))
vi.mock('../../../utils/forecastResourceSuggest', () => ({ suggestForecastResources: vi.fn() }))
vi.mock('../../../engines/payment-engine/teacherDownloads', () => ({ requireTeacherDownload: () => true }))
vi.mock('../../../utils/teacherLibraryService', () => ({
  listMyGenerations: mocks.list,
  getGeneration: mocks.get,
  titleForGeneration: () => 'Saved scheme',
  saveWeeklyForecastGeneration: mocks.save,
  newGenerationId: () => `new-${mocks.ids += 1}`,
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
    return { status: 'idle', flush: vi.fn(), clear: mocks.clear, clearMatching: mocks.clearMatching }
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
const Where = () => <output data-testid="where">{useLocation().search}</output>
async function open(path = '/') {
  const view = render(<MemoryRouter initialEntries={[path]}><WeeklyForecastStudio /><Where /></MemoryRouter>)
  await settle()
  return view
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
    mocks.get.mockReset()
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

  const SCHEME = {
    id: 's1',
    inputs: { grade: 'G5', subject: 'mathematics', term: 1 },
    output: { header: { term: 1, subject: 'Mathematics' }, weeks: [{ week: 2, topic: 'Sets', subtopics: ['Union', 'Difference'], teachingLearningActivities: ['Draw', 'Sort', 'Count'] }] },
  }
  const withScheme = () => mocks.list.mockImplementation(async ({ tool }) => (tool === 'scheme_of_work' ? [SCHEME] : []))
  const chooseAndBuild = async () => {
    fireEvent.change(screen.getByLabelText('Saved scheme'), { target: { value: 's1' } })
    fireEvent.change(screen.getByLabelText('Week'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: /Build the week/ }))
    await settle()
  }
  const activities = () => mocks.draft.opts.state.days.map((d) => d.learningActivities.join('+'))

  it("takes the scheme's class and shares its activities over the days", async () => {
    withScheme()
    await open()
    await chooseAndBuild()
    expect(mocks.draft.opts.state).toMatchObject({ grade: 'G5', subjectLabel: 'Mathematics' })
    expect(mocks.selector.value).toMatchObject({ gradeLabel: 'Grade 5' })
    expect(new Set(activities())).toEqual(new Set(['Draw', 'Sort', 'Count']))
  })

  it('puts everything on every day when the teacher asks for that', async () => {
    withScheme()
    await open()
    fireEvent.click(screen.getByRole('checkbox', { name: /Same for every day/ }))
    await chooseAndBuild()
    expect(new Set(activities())).toEqual(new Set(['Draw+Sort+Count']))
  })

  it('asks before a build replaces days the teacher wrote, and gives them back', async () => {
    withScheme()
    await open()
    await restore({ ...DRAFT, generationId: null })
    await chooseAndBuild()
    expect(screen.getByText('Replace the days you wrote?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep mine' }))
    expect(mocks.draft.opts.state.days).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /Build the week/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
    await settle()
    expect(mocks.draft.opts.state.days[0].subtopic).toBe('Union, Difference')
    expect(mocks.draft.opts.state.grade).toBe('G5')

    // Nothing edited since the build, so a second build needs no question.
    fireEvent.click(screen.getByRole('button', { name: 'Bring them back' }))
    await settle()
    expect(mocks.draft.opts.state).toMatchObject({ grade: 'G4', days: [{ topic: 'Sets', subtopic: '' }] })
  })

  it("points out a scheme for another class while the teacher's own days are there", async () => {
    withScheme()
    await open()
    await restore({ ...DRAFT, generationId: null })
    fireEvent.change(screen.getByLabelText('Saved scheme'), { target: { value: 's1' } })
    expect(mocks.draft.opts.state.grade).toBe('G4')
    fireEvent.click(screen.getByRole('button', { name: /Use the scheme/ }))
    await settle()
    expect(mocks.draft.opts.state.grade).toBe('G5')
  })

  const FORECAST = {
    id: 'f1', ownerUid: 't1', tool: 'weekly_forecast', status: 'complete',
    output: {
      header: { school: 'Mansa Primary', grade: 'G4', subject: 'Mathematics', curriculum: 'obc', term: 2, year: '2027', weekNumber: 3 },
      days: [{ ...DRAFT.days[0], topic: 'Angles', remarks: 'Half the class was away' }],
    },
  }

  it('opens a saved forecast from its address and saves over it', async () => {
    mocks.get.mockResolvedValue(FORECAST)
    await open('/?gen=f1')
    expect(mocks.draft.opts.enabled).toBe(false)
    expect(mocks.selector.value).toMatchObject({ curriculumMode: 'previous', gradeLabel: 'Grade 4' })
    pick(OBC_G4)
    await settle(5000)
    expect(mocks.save).not.toHaveBeenCalled()

    mocks.save.mockResolvedValue('f1')
    fireEvent.change(screen.getByDisplayValue('Half the class was away'), { target: { value: 'Teach it again' } })
    await settle(3000)
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(mocks.save.mock.calls[0][0]).toMatchObject({
      existingId: 'f1',
      artifact: { header: { school: 'Mansa Primary', weekNumber: 3 }, days: [{ remarks: 'Teach it again' }] },
    })
  })

  it('says so when a saved forecast could not be opened, and starts a new one', async () => {
    mocks.get.mockResolvedValue(null)
    await open('/?gen=gone')
    expect(screen.getByText('We could not open that forecast')).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent('')
  })

  it('never turns an opened forecast into another week', async () => {
    withScheme()
    mocks.get.mockResolvedValue(FORECAST)
    await open('/?gen=f1')
    await chooseAndBuild()
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
    await settle(3000)
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(mocks.save.mock.calls[0][0].existingId).toBeNull()
  })

  it('keeps the address of a forecast once it is saved', async () => {
    await open()
    await restore({ ...DRAFT, generationId: null })
    mocks.save.mockResolvedValue('new1')
    await settle(3000)
    expect(screen.getByTestId('where')).toHaveTextContent('?gen=new1')
    expect(mocks.draft.opts.enabled).toBe(false)
    expect(screen.getByDisplayValue('Sets')).toBeInTheDocument()
  })

  it('does not file a forecast with no class', async () => {
    await open()
    await restore({ ...DRAFT, generationId: null, grade: '', subjectLabel: '' })
    await settle(6000)
    expect(mocks.save).not.toHaveBeenCalled()
    expect(screen.getByText(/this forecast is saved in My Library/)).toBeInTheDocument()
  })

  it('carries the week into the lesson plan and the record of work', async () => {
    mocks.list.mockImplementation(async ({ tool }) => (tool === 'record_of_work'
      ? [{ id: 'r1', tool, output: { header: { grade: 'G4', subject: 'Mathematics', term: 2, year: '2027' }, weeks: [{ week: '1' }] } }]
      : []))
    mocks.get.mockResolvedValue(FORECAST)
    await open('/?gen=f1')
    const to = Object.fromEntries(mocks.steps.actions.map((a) => [a.key, a.to]))
    const lesson = new URLSearchParams(to.lesson.split('?')[1])
    expect(Object.fromEntries(lesson)).toMatchObject({ topic: 'Angles', term: '2', week: '3' })
    expect(Object.values(to)).toContain('/teacher/generate/record-of-work?gen=r1&week=3')
  })

  const remark = (value) => fireEvent.change(screen.getAllByLabelText(/Remarks/)[0], { target: { value } })

  it('keeps what is typed while the first save is on its way, when the teacher leaves', async () => {
    let finish
    mocks.save.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    const view = await open()
    await restore({ ...DRAFT, generationId: null })
    await settle(3000)
    const { newId } = mocks.save.mock.calls[0][0]
    expect(newId).toBe(mocks.draft.opts.state.newDocId)
    remark('Teach it again')
    view.unmount()
    expect(mocks.save.mock.calls[1][0]).toMatchObject({ existingId: newId, artifact: { days: [{ remarks: 'Teach it again' }] } })
    mocks.clearMatching.mockClear()
    await act(async () => { finish(newId) })
    expect(mocks.clearMatching.mock.calls[0][0]({ newDocId: newId })).toBe(true)
  })

  it('saves a restored draft over the forecast its first save made', async () => {
    mocks.save.mockImplementation(async ({ existingId }) => {
      if (!existingId) throw Object.assign(new Error('refused'), { code: 'permission-denied' })
      return existingId
    })
    await open()
    await restore({ ...DRAFT, generationId: null, newDocId: 'made' })
    await settle(3000)
    expect(mocks.save.mock.calls.map(([c]) => [c.existingId, c.newId])).toEqual([[null, 'made'], ['made', undefined]])
    expect(screen.getByTestId('where')).toHaveTextContent('?gen=made')
  })

  it('Back to a forecast that was open opens it again, and saves over it', async () => {
    mocks.get.mockResolvedValue(FORECAST)
    mocks.save.mockResolvedValue('f1')
    let go
    const Go = () => { go = useNavigate(); return null }
    render(<MemoryRouter initialEntries={['/?gen=f1']}><WeeklyForecastStudio /><Where /><Go /></MemoryRouter>)
    await settle()
    act(() => go('/'))
    await settle()
    expect(screen.queryByDisplayValue('Angles')).toBeNull()
    act(() => go(-1))
    await settle()
    expect(screen.getByTestId('where')).toHaveTextContent('?gen=f1')
    expect(screen.getByDisplayValue('Angles')).toBeInTheDocument()
    remark('Typed after Back')
    await settle(3000)
    expect(mocks.save.mock.calls[0][0].existingId).toBe('f1')
  })
})
