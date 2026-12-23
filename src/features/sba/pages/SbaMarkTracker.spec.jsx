import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// The draft manager runs for real; only its stores are stubbed, so these cover
// what a teacher sees while a saved sheet loads and what is written on a switch.
const store = vi.hoisted(() => ({ load: null }))

vi.mock('../../../hooks/draft/draftIdbStore.js', () => ({
  writeLocalMirror: vi.fn(),
  idbGetDraft: vi.fn(async () => null),
  idbPutDraft: vi.fn(async () => {}),
  idbDeleteDraft: vi.fn(async () => {}),
  idbSweepExpired: vi.fn(async () => {}),
}))
vi.mock('../../../hooks/draft/draftCloudSync.js', () => ({
  saveDraftRemote: vi.fn(async () => 'synced'),
  deleteDraftRemote: vi.fn(async () => {}),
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
import { saveSbaMarkSheetGeneration } from '../../../utils/teacherLibraryService'

const NOTHING = { draft: null, source: null, remoteVersions: [] }
const firstName = () => screen.getByLabelText('Pupil 1 name')

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  store.load = async () => NOTHING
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
