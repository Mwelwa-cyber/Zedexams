import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// The draft manager runs for real; only its stores are stubbed, so these cover
// what a teacher sees while a saved sheet loads and what is written on a switch.
const store = vi.hoisted(() => ({
  load: null, device: [], documents: [], document: null,
  profile: { loading: false, profile: {}, assignments: [], context: {} },
}))

vi.mock('../../../hooks/draft/draftIdbStore.js', () => ({
  writeLocalMirror: vi.fn(),
  idbGetDraft: vi.fn(async () => null),
  idbPutDraft: vi.fn(async () => {}),
  idbDeleteDraft: vi.fn(async () => {}),
  idbSweepExpired: vi.fn(async () => {}),
  idbListDrafts: vi.fn(async () => store.device),
}))
vi.mock('../../../hooks/draft/draftCloudSync.js', () => ({
  saveDraftRemote: vi.fn(async () => 'synced'),
  deleteDraftRemote: vi.fn(async () => {}),
  listDraftsRemote: vi.fn(async () => []),
  loadDraftMerged: vi.fn((args) => store.load(args)),
}))
vi.mock('../../../hooks/draft/draftTabLock.js', () => ({
  createTabLock: () => ({ stop: () => {}, getStatus: () => 'owner' }),
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 't1' }, userProfile: { teacherPlan: 'pro' }, isAdmin: false }),
}))
vi.mock('../../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: { featureFlags: {} } }),
}))
vi.mock('../../../utils/teacherLibraryService', () => ({
  saveSbaMarkSheetGeneration: vi.fn(async () => 'g1'),
  saveSbaPlanGeneration: vi.fn(async () => 'g1'),
  isFreePlanTeacher: () => false,
  listMyGenerations: vi.fn(async () => store.documents),
  getGeneration: vi.fn(async () => store.document),
}))
vi.mock('../../teacherSettings', () => ({ useTeachingProfile: () => store.profile }))
vi.mock('../../../shared/components/ImportFromClassListModal', () => ({
  default: ({ onImport }) => (
    <button type="button" onClick={() => onImport({
      register: { className: '4 Red', grade: '4', year: 2026 },
      entries: [{ id: 'a', fullName: 'Bwalya Tembo' }, { id: 'b', fullName: 'Chanda Phiri' }],
    })}
    >
      pick 4 Red
    </button>
  ),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/StudioPageHeader', () => ({ default: () => null }))
vi.mock('../../../shared/components/DraftStatusIndicator', () => ({ default: () => null }))
vi.mock('../components/SbaWorkflowNote', () => ({ default: () => null }))
vi.mock('../../../shared/components/Toast', () => ({
  useToast: () => ({ error: vi.fn(), success: vi.fn(), info: vi.fn() }),
}))
vi.mock('../../../engines/export-engine/sbaTrackerToDocx', () => ({ downloadSbaTrackerDocx: vi.fn() }))
vi.mock('../../../engines/export-engine/sbaTrackerToXlsx', () => ({ downloadSbaTrackerXlsx: vi.fn() }))
vi.mock('../../../engines/export-engine/sbaPlannerToDocx', () => ({ downloadSbaPlannerDocx: vi.fn() }))

import SbaMarkTracker from './SbaMarkTracker.jsx'
import SbaYearPlanner from './SbaYearPlanner.jsx'
import { idbPutDraft } from '../../../hooks/draft/draftIdbStore.js'
import { saveSbaMarkSheetGeneration, saveSbaPlanGeneration } from '../../../utils/teacherLibraryService'

const NOTHING = { draft: null, source: null, remoteVersions: [] }
const firstName = () => screen.getByLabelText('Pupil 1 name')

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  store.load = async () => NOTHING
  store.device = []
  store.documents = []
  store.document = null
  store.profile = { loading: false, profile: {}, assignments: [], context: {} }
  saveSbaMarkSheetGeneration.mockImplementation(async () => 'g1')
})

const draftOf = (over) => ({ schemaVersion: 1, savedAt: Date.now(), header: {}, generationId: null, ...over })
const pupil = (name, marks = {}) => ({ id: name, name, marks })
async function openTracker(path = '/?curriculum=cbc&subject=mathematics&grade=G4') {
  render(<MemoryRouter initialEntries={[path]}><SbaMarkTracker /></MemoryRouter>)
  await waitFor(() => expect(firstName()).toBeEnabled())
}
const firstMark = () => screen.getAllByRole('textbox', { name: /^Pupil 1 (?!name)|^Mwansa / })[0]

describe('SBA sheets, one per class and year', () => {
  it('asks before a new class name lands on a sheet with pupils, and a new sheet leaves the old one alone', async () => {
    store.load = async ({ draftId }) => (draftId === 'sba_tracker-cbc-mathematics-G4'
      ? { draft: draftOf({ header: { className: '4 Blue', year: '2026' }, pupils: [pupil('Mwansa')], generationId: 'g7' }), source: 'remote', remoteVersions: [] }
      : NOTHING)
    await openTracker()
    await waitFor(() => expect(firstName()).toHaveValue('Mwansa'))
    fireEvent.change(screen.getByLabelText('Class'), { target: { value: '4 Red' } })
    fireEvent.blur(screen.getByLabelText('Class'))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Start a new sheet for 4 Red · 2026?')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start a new sheet' })) })
    await waitFor(() => expect(firstName()).toBeEnabled())
    expect(firstName()).toHaveValue('')
    expect(screen.getByLabelText('Class')).toHaveValue('4 Red')
    // The old class is still one tap away, under its own name.
    expect(screen.getByRole('option', { name: '4 Blue · 2026' })).toBeInTheDocument()

    fireEvent.change(firstName(), { target: { value: 'Tembo' } })
    fireEvent.click(screen.getByRole('button', { name: /save to library/i }))
    await waitFor(() => expect(saveSbaMarkSheetGeneration).toHaveBeenCalled())
    expect(saveSbaMarkSheetGeneration.mock.calls.at(-1)[0].existingId).toBeNull()
    await act(async () => { fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'english' } }) })
    const written = idbPutDraft.mock.calls.map(([a]) => a).filter((a) => a.payload.pupils.some((p) => p.name === 'Tembo'))
    expect(written.length).toBeGreaterThan(0)
    for (const a of written) expect(a.draftId).toMatch(/^sba_tracker-cbc-mathematics-G4@.+/)
  })

  it('a spelling mistake in the class name can be changed on the same sheet', async () => {
    store.load = async () => ({ draft: draftOf({ header: { className: '4 Bleu', year: '2026' }, pupils: [pupil('Mwansa')] }), source: 'remote', remoteVersions: [] })
    await openTracker()
    await waitFor(() => expect(screen.getByLabelText('Class')).toHaveValue('4 Bleu'))
    fireEvent.change(screen.getByLabelText('Class'), { target: { value: '4 Blue' } })
    fireEvent.blur(screen.getByLabelText('Class'))
    fireEvent.click(screen.getByRole('button', { name: 'Change the name only' }))
    expect(screen.getByLabelText('Class')).toHaveValue('4 Blue')
    expect(firstName()).toHaveValue('Mwansa')
  })

  it('opens the library document in ?gen= and saves back to that document', async () => {
    store.document = {
      id: 'doc9', tool: 'sba_mark_sheet', status: 'complete', ownerUid: 't1',
      output: { header: { curriculum: 'obc', subject: 'english', grade: 'G6', className: '6 Green', year: '2025' }, pupils: [{ name: 'Lungu', marks: {} }] },
    }
    render(<MemoryRouter initialEntries={['/?gen=doc9']}><SbaMarkTracker /></MemoryRouter>)
    await waitFor(() => expect(firstName()).toHaveValue('Lungu'))
    expect(screen.getByLabelText('Class')).toHaveValue('6 Green')
    expect(screen.getByLabelText('Grade')).toHaveValue('G6')
    await waitFor(() => expect(firstName()).toBeEnabled())
    fireEvent.change(firstName(), { target: { value: 'Lungu M' } })
    fireEvent.click(screen.getByRole('button', { name: /update in library/i }))
    await waitFor(() => expect(saveSbaMarkSheetGeneration).toHaveBeenCalled())
    expect(saveSbaMarkSheetGeneration.mock.calls[0][0].existingId).toBe('doc9')
  })

  it('says so when the saved sheet cannot be opened', async () => {
    render(<MemoryRouter initialEntries={['/?gen=gone']}><SbaMarkTracker /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not open that saved mark sheet')
  })

  it('a sheet whose draft has expired comes back from the library', async () => {
    store.documents = [{ id: 'old1', tool: 'sba_mark_sheet', createdAt: 5, output: { header: { curriculum: 'cbc', subject: 'mathematics', grade: 'G4', className: '4 Blue', year: '2026' }, pupils: [{ name: 'Zulu', marks: {} }] } }]
    await openTracker()
    await waitFor(() => expect(firstName()).toHaveValue('Zulu'))
  })

  it('opens on the class in the Teaching Profile', async () => {
    store.profile = { ...store.profile, assignments: [{ id: 'a1', isActive: true, grade: 'G6', subject: 'english', className: '6 Green', curriculumType: 'previous' }] }
    render(<MemoryRouter><SbaMarkTracker /></MemoryRouter>)
    await waitFor(() => expect(screen.getByLabelText('Class')).toHaveValue('6 Green'))
    expect(screen.getByLabelText('Grade')).toHaveValue('G6')
    expect(screen.getByLabelText('Subject')).toHaveValue('english')
  })
})

describe('SBA marks and pupils', () => {
  it('a mark that is too high stays as typed, is named, and is left out of the total and the saved copy', async () => {
    await openTracker()
    fireEvent.change(firstName(), { target: { value: 'Mwansa' } })
    const box = firstMark()
    fireEvent.change(box, { target: { value: '99' } })
    expect(box).toHaveValue('99')
    expect(box).toHaveAccessibleDescription(/^More than \d+$/)
    expect(screen.getByText(/1 mark needs fixing/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /save to library/i }))
    await waitFor(() => expect(saveSbaMarkSheetGeneration).toHaveBeenCalled())
    expect(saveSbaMarkSheetGeneration.mock.calls[0][0].artifact.pupils).toEqual([{ name: 'Mwansa', marks: {} }])
    fireEvent.change(box, { target: { value: '7' } })
    expect(box).not.toHaveAccessibleDescription()
  })

  it('a row with marks and no name is named, not dropped', async () => {
    await openTracker()
    const box = firstMark()
    fireEvent.change(box, { target: { value: '5' } })
    fireEvent.blur(box)
    expect(firstName()).toHaveValue('Pupil 1')
  })

  it('a removed pupil comes back with Undo, in the same place', async () => {
    store.load = async () => ({ draft: draftOf({ pupils: [pupil('Mwansa'), pupil('Banda')] }), source: 'remote', remoteVersions: [] })
    await openTracker()
    await waitFor(() => expect(firstName()).toHaveValue('Mwansa'))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Mwansa' }))
    expect(firstName()).toHaveValue('Banda')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(firstName()).toHaveValue('Mwansa')
  })

  it('loads the names of a class, on its own sheet when another class is open', async () => {
    store.load = async ({ draftId }) => (draftId === 'sba_tracker-cbc-mathematics-G4'
      ? { draft: draftOf({ header: { className: '4 Blue', year: '2026' }, pupils: [pupil('Mwansa')] }), source: 'remote', remoteVersions: [] }
      : NOTHING)
    await openTracker()
    await waitFor(() => expect(firstName()).toHaveValue('Mwansa'))
    fireEvent.click(screen.getByRole('button', { name: /load a class/i }))
    const pick = await screen.findByText('pick 4 Red')
    await act(async () => { fireEvent.click(pick) })
    await waitFor(() => expect(firstName()).toHaveValue('Bwalya Tembo'))
    expect(screen.getByLabelText('Class')).toHaveValue('4 Red')
    expect(screen.getByLabelText('Pupil 2 name')).toHaveValue('Chanda Phiri')
    expect(screen.getByRole('option', { name: '4 Blue · 2026' })).toBeInTheDocument()
  })

  it('"Mark all done" in the Year Planner can be undone', async () => {
    render(<MemoryRouter initialEntries={['/?curriculum=cbc&subject=mathematics&grade=G4']}><SbaYearPlanner /></MemoryRouter>)
    const task = screen.getAllByLabelText(/ status$/)[0]
    await waitFor(() => expect(task).toBeEnabled())
    fireEvent.change(task, { target: { value: 'planned' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mark all done' }))
    expect(task).toHaveValue('marked')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(task).toHaveValue('planned')
    expect(saveSbaPlanGeneration).not.toHaveBeenCalled()
  })
})

describe('SBA sheets and their saved drafts', () => {
  it('locks the sheet until the saved one has loaded, then shows it', async () => {
    let finish
    store.load = () => new Promise((resolve) => { finish = resolve })
    render(<MemoryRouter initialEntries={['/?curriculum=cbc']}><SbaMarkTracker /></MemoryRouter>)
    expect(firstName()).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Opening your saved sheet')
    await waitFor(() => expect(finish).toBeTypeOf('function'))
    await act(async () => finish({
      draft: { schemaVersion: 1, savedAt: Date.now(), header: {}, pupils: [{ id: 'p', name: 'Mwansa', marks: {} }], generationId: null },
      source: 'remote',
      remoteVersions: [],
    }))
    await waitFor(() => expect(firstName()).toBeEnabled())
    expect(firstName()).toHaveValue('Mwansa')
  })

  it('unlocks an empty sheet when there is no saved one, or the look-up fails', async () => {
    store.load = async () => { throw new Error('offline') }
    render(<MemoryRouter initialEntries={['/?curriculum=cbc']}><SbaMarkTracker /></MemoryRouter>)
    await waitFor(() => expect(firstName()).toBeEnabled())
  })

  it.each([['Subject', 'english'], ['Grade', 'G5']])('changing the %s saves the last edit to the sheet it was made on', async (label, value) => {
    render(<MemoryRouter initialEntries={['/?curriculum=cbc&subject=mathematics&grade=G4']}><SbaMarkTracker /></MemoryRouter>)
    await waitFor(() => expect(firstName()).toBeEnabled())
    fireEvent.change(firstName(), { target: { value: 'Mwansa' } })
    await act(async () => { fireEvent.change(screen.getByLabelText(label), { target: { value } }) })
    const saved = idbPutDraft.mock.calls.map(([arg]) => arg)
    expect(saved).toHaveLength(1)
    expect(saved[0].draftId).toContain('mathematics-G4')
    expect(saved[0].payload.pupils[0].name).toBe('Mwansa')
  })

  it('another subject can be opened while a library save is stuck, and the last edit is still sent', async () => {
    saveSbaMarkSheetGeneration.mockImplementation(() => new Promise(() => {})) // offline: never answers
    store.load = async ({ draftId }) => (draftId.includes('mathematics') ? {
      draft: { schemaVersion: 1, savedAt: Date.now(), header: {}, pupils: [{ id: 'p', name: 'Mwansa', marks: {} }], generationId: 'g7' },
      source: 'remote',
      remoteVersions: [],
    } : NOTHING)
    render(<MemoryRouter initialEntries={['/?curriculum=cbc&subject=mathematics&grade=G4']}><SbaMarkTracker /></MemoryRouter>)
    await waitFor(() => expect(firstName()).toHaveValue('Mwansa'))
    fireEvent.change(firstName(), { target: { value: 'Mwansa B' } })
    fireEvent.click(screen.getByRole('button', { name: /update in library/i }))
    expect(saveSbaMarkSheetGeneration).toHaveBeenCalledTimes(1)
    fireEvent.change(firstName(), { target: { value: 'Mwansa Banda' } })
    expect(screen.getByLabelText('Subject')).toBeEnabled()
    await act(async () => { fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'english' } }) })
    expect(saveSbaMarkSheetGeneration).toHaveBeenCalledTimes(2)
    const last = saveSbaMarkSheetGeneration.mock.calls[1][0]
    expect(last.existingId).toBe('g7')
    expect(last.artifact.header.subject).toBe('mathematics')
    expect(last.artifact.pupils[0].name).toBe('Mwansa Banda')
  })

  it('the Year Planner locks and saves the same way', async () => {
    render(<MemoryRouter initialEntries={['/?curriculum=cbc&subject=mathematics&grade=G4']}><SbaYearPlanner /></MemoryRouter>)
    const task = screen.getAllByLabelText(/ status$/)[0]
    expect(task).toBeDisabled()
    await waitFor(() => expect(task).toBeEnabled())
    fireEvent.change(task, { target: { value: 'marked' } })
    await act(async () => { fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'english' } }) })
    expect(idbPutDraft.mock.calls[0][0].draftId).toContain('mathematics-G4')
    expect(Object.values(idbPutDraft.mock.calls[0][0].payload.statuses)).toContain('marked')
  })
})

// The library save waits for typing to stop. A teacher who left first kept the
// last marks in the draft only, and the sheet then opened as "Saved" for good.
describe('the library copy keeps up with the sheet', () => {
  const PATH = '/?curriculum=cbc&subject=mathematics&grade=G4'
  const NOW = Date.now()
  const draftWith = (over) => async ({ draftId }) => (draftId.includes('mathematics-G4')
    ? { draft: draftOf({ header: { className: '4 Blue', year: '2026' }, generationId: 'g7', savedAt: NOW, ...over }), source: 'remote', remoteVersions: [] }
    : NOTHING)
  const libraryCopy = (output) => ({
    id: 'g7', tool: 'sba_mark_sheet', ownerUid: 't1',
    output: { ...output, header: { curriculum: 'cbc', subject: 'mathematics', grade: 'G4', className: '4 Blue', year: '2026' } },
  })
  const hideTab = () => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pagehide'))
    delete document.visibilityState
  }

  it('sends the last change when the page is left at once, and only once', async () => {
    store.load = draftWith({ pupils: [pupil('Mwansa')] })
    const { unmount } = render(<MemoryRouter initialEntries={[PATH]}><SbaMarkTracker /></MemoryRouter>)
    await waitFor(() => expect(firstName()).toHaveValue('Mwansa'))
    fireEvent.change(firstName(), { target: { value: 'Mwansa Banda' } })
    await act(async () => { hideTab() })
    expect(saveSbaMarkSheetGeneration).toHaveBeenCalledTimes(1)
    expect(saveSbaMarkSheetGeneration.mock.calls[0][0]).toMatchObject({ existingId: 'g7', artifact: { pupils: [{ name: 'Mwansa Banda' }] } })
    unmount()
    expect(saveSbaMarkSheetGeneration).toHaveBeenCalledTimes(1)
  })

  it('sends it when another page opens, and sends nothing for a sheet only looked at', async () => {
    store.load = draftWith({ statuses: { x: 'planned' } })
    const first = render(<MemoryRouter initialEntries={[PATH]}><SbaYearPlanner /></MemoryRouter>)
    await waitFor(() => expect(screen.getAllByLabelText(/ status$/)[0]).toBeEnabled())
    first.unmount()
    expect(saveSbaPlanGeneration).not.toHaveBeenCalled()

    const second = render(<MemoryRouter initialEntries={[PATH]}><SbaYearPlanner /></MemoryRouter>)
    const task = screen.getAllByLabelText(/ status$/)[0]
    await waitFor(() => expect(task).toBeEnabled())
    fireEvent.change(task, { target: { value: 'marked' } })
    second.unmount()
    expect(saveSbaPlanGeneration).toHaveBeenCalledTimes(1)
    expect(Object.values(saveSbaPlanGeneration.mock.calls[0][0].artifact.statuses)).toContain('marked')
  })

  it('a draft newer than the library copy is not called saved, and is sent', async () => {
    store.load = draftWith({ pupils: [pupil('Mwansa'), pupil('Tembo')] })
    store.documents = [libraryCopy({ savedAt: NOW - 60000, pupils: [{ name: 'Mwansa', marks: {} }] })]
    const { unmount } = render(<MemoryRouter initialEntries={[PATH]}><SbaMarkTracker /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: /update in library/i })).toBeInTheDocument()
    unmount()
    expect(saveSbaMarkSheetGeneration.mock.calls[0][0].artifact.pupils.map((p) => p.name)).toEqual(['Mwansa', 'Tembo'])
  })

  it('a draft that matches, or is older than the library copy, writes nothing over it', async () => {
    store.load = draftWith({ pupils: [pupil('Mwansa')] })
    for (const output of [
      { pupils: [{ name: 'Mwansa', marks: {} }] },
      { savedAt: NOW + 60000, pupils: [{ name: 'Mwansa', marks: {} }, { name: 'Phiri', marks: {} }] },
    ]) {
      store.documents = [libraryCopy(output)]
      const { unmount } = render(<MemoryRouter initialEntries={[PATH]}><SbaMarkTracker /></MemoryRouter>)
      await waitFor(() => expect(firstName()).toHaveValue('Mwansa'))
      await act(async () => {})
      expect(screen.queryByRole('button', { name: /update in library/i })).toBeNull()
      unmount()
    }
    expect(saveSbaMarkSheetGeneration).not.toHaveBeenCalled()
  })

  it('a change made while a save is on its way is still waiting to be sent', async () => {
    let finish
    saveSbaMarkSheetGeneration.mockImplementationOnce(() => new Promise((done) => { finish = () => done('g7') }))
    store.load = draftWith({ pupils: [pupil('Mwansa')] })
    render(<MemoryRouter initialEntries={[PATH]}><SbaMarkTracker /></MemoryRouter>)
    await waitFor(() => expect(firstName()).toHaveValue('Mwansa'))
    fireEvent.change(firstName(), { target: { value: 'Mwansa B' } })
    fireEvent.click(screen.getByRole('button', { name: /update in library/i }))
    fireEvent.change(firstName(), { target: { value: 'Mwansa Banda' } })
    await act(async () => { finish() })
    expect(screen.getByRole('button', { name: /update in library/i })).toBeEnabled()
  })
})
