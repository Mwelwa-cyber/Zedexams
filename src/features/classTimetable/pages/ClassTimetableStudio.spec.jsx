/**
 * ClassTimetableStudio — what a teacher has already done must survive:
 * a restored draft keeps its hand-set periods, "Edit setup" does not refill
 * the week, a locked double is refused, an edit made while a save is running
 * is still saved, and a timetable opened from My Library (?gen=) comes back as
 * it was and saves over itself. A new one starts from the teacher's own class.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  draft: null, clear: null, workspace: null, save: null, toast: null, gen: null, classes: [], at: '',
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: {}, isAdmin: false }),
}))
vi.mock('../../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => ({ settings: {} }) }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => h.toast }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/DraftRecoveryPrompt', () => ({ default: () => null }))
vi.mock('../../teacherSettings', () => ({ useTeachingProfile: () => ({ assignments: [] }) }))
vi.mock('../services/siblingTimetables', () => ({ loadSiblingTimetables: async () => ({ siblings: [], checkedAt: 1 }) }))
vi.mock('../../../utils/teacherLibraryService', () => ({
  saveClassTimetableGeneration: (...a) => h.save(...a),
  isFreePlanTeacher: () => false,
  newGenerationId: () => `new-${h.ids += 1}`,
  getGeneration: async (id) => (h.gen?.id === id ? h.gen : null),
}))
vi.mock('../../../utils/classRegister', () => ({ listTeacherRegisters: async () => h.classes }))
vi.mock('../../../engines/payment-engine/teacherDownloads', () => ({ requireTeacherDownload: () => true }))
vi.mock('../../../hooks/draft/useDraftManager', () => ({ useDraftManager: (o) => { h.draft = o; return { clear: h.clear, clearMatching: async () => {} } } }))
vi.mock('../components/TimetableWorkspace', () => ({ default: (p) => { h.workspace = p; return <div>workspace</div> } }))

import ClassTimetableStudio from './ClassTimetableStudio'

/** A saved Grade 5 week: hand-set periods, a renamed subject, one double. */
function savedDraft(over = {}) {
  const s = h.draft.state
  const subjects = s.subjects.map((x, i) => (i === 0 ? { ...x, periodsPerWeek: 3, abbreviation: 'MINE' } : x))
  return {
    header: { grade: 'G5' }, days: s.days, subjects,
    timing: { ...s.timing, session: 'full', periodMinutes: 60, lessonPeriods: 6 },
    curriculumId: s.curriculumId, selectedOptions: { ...s.selectedOptions },
    blocks: [{ blockId: 'b1', day: 'Monday', startSlot: 1, length: 2, label: subjects[0].label, type: 'curriculum', locked: true }],
    generationId: 'gen1',
    ...over,
  }
}

function Address() {
  h.at = useLocation().search
  return null
}

function renderStudio(search = '') {
  return render(<MemoryRouter initialEntries={[`/t${search}`]}><Address /><ClassTimetableStudio /></MemoryRouter>)
}

function renderRestored(over) {
  renderStudio()
  const saved = savedDraft(over)
  act(() => h.draft.onRestore(saved))
  return saved
}

beforeEach(() => {
  // A Thursday in Term 3.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-12T08:00:00+02:00') })
  window.localStorage.clear()
  h.workspace = null
  h.draft = null
  h.gen = null
  h.classes = []
  h.ids = 0
  h.clear = vi.fn(async () => {})
  h.save = vi.fn(async () => 'gen1')
  h.toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
})
afterEach(() => { vi.useRealTimers() })

describe('ClassTimetableStudio', () => {
  it('keeps the restored subject list and does not mark the library copy stale', () => {
    const saved = renderRestored()
    expect(h.draft.state.subjects).toEqual(saved.subjects)
    expect(h.workspace.dirtySinceSave).toBe(false)
  })

  it('goes back to the week from Edit setup without refilling it', () => {
    const saved = renderRestored()
    act(() => h.workspace.onEditSetup())
    fireEvent.click(screen.getByRole('button', { name: /Next: School day/ }))
    fireEvent.click(screen.getByRole('button', { name: /Next: Subjects/ }))
    fireEvent.click(screen.getByRole('button', { name: /Back to the week/ }))
    expect(h.workspace.blocks).toEqual(saved.blocks)
    expect(h.draft.state.subjects).toEqual(saved.subjects)
  })

  it('refuses to replace or clear a locked double period', () => {
    const saved = renderRestored()
    act(() => h.workspace.onSetCell('Monday', 1, 'Something else'))
    act(() => h.workspace.onSetCell('Monday', 1, ''))
    expect(h.workspace.blocks).toEqual(saved.blocks)
    expect(h.toast.error).toHaveBeenCalledTimes(2)
  })

  it('stays unsaved when a lesson is placed while the save is running', async () => {
    renderRestored()
    act(() => h.workspace.onSetCell('Tuesday', 1, 'Mathematics'))
    let finish
    h.save = vi.fn(() => new Promise((r) => { finish = r }))
    let saving
    act(() => { saving = h.workspace.onSaveDraft() })
    act(() => h.workspace.onSetCell('Tuesday', 2, 'Mathematics'))
    await act(async () => { finish('gen1'); await saving })
    expect(h.workspace.dirtySinceSave).toBe(true)
    h.save = vi.fn(async () => 'gen1')
    await act(async () => { await h.workspace.onSaveDraft() })
    expect(h.workspace.dirtySinceSave).toBe(false)
  })

  it('starts from the teacher\'s own class, in the term school is in', async () => {
    h.classes = [
      { id: 'c1', className: '6 Blue', grade: '6', year: 2026, term: 'Term 1', school: 'Matero', classTeacherName: 'Mrs Zulu' },
      { id: 'c2', className: '4 Red', grade: '4', year: 2026 },
    ]
    renderStudio()
    await waitFor(() => expect(h.draft.state.header).toMatchObject({
      grade: 'G6', className: '6 Blue', term: '3', year: '2026', school: 'Matero', teacherName: 'Mrs Zulu',
    }))
    fireEvent.click(screen.getByRole('button', { name: '4 Red' }))
    expect(h.draft.state.header).toMatchObject({ grade: 'G4', className: '4 Red', teacherName: 'Mrs Zulu' })
    expect(h.draft.state.curriculumId).toBe('cbc-2023')
    expect(h.draft.state.subjects.length).toBeGreaterThan(0)
  })

  it('does not put a class over what the teacher has typed', async () => {
    h.classes = [{ id: 'c1', className: '6 Blue', grade: '6', year: 2026 }]
    renderStudio()
    fireEvent.change(screen.getByPlaceholderText('e.g. Grade 5 Blue'), { target: { value: '5 Red' } })
    await screen.findByRole('button', { name: '6 Blue' })
    expect(h.draft.state.header).toMatchObject({ grade: 'G5', className: '5 Red' })
  })

  it('is not late against a knock-off time nobody chose', () => {
    renderRestored({ generationId: null })
    const { timing } = h.draft.state
    expect(timing.endTimeSet).toBe(false)
    expect(h.workspace.knockOffDelta).toBeNull()
    act(() => h.draft.onRestore({ timing: { ...timing, endTime: '12:00', endTimeSet: true } }))
    expect(h.workspace.knockOffDelta).toBeGreaterThan(0)
  })

  /** What My Library holds after one save. */
  async function savedCopy() {
    const { unmount } = renderStudio()
    const draft = savedDraft({ generationId: null })
    act(() => h.draft.onRestore({ ...draft, languageName: 'Silozi', weekMode: 'exact', dayCounts: { Monday: 5 } }))
    await act(async () => { await h.workspace.onSaveDraft() })
    const { artifact } = h.save.mock.calls[0][0]
    unmount()
    h.workspace = null
    return { id: 'gen1', tool: 'class_timetable', status: 'complete', ownerUid: 'u1', output: JSON.parse(JSON.stringify(artifact)) }
  }

  it('gives a first save its address and drops the draft', async () => {
    renderRestored({ generationId: null })
    await act(async () => { await h.workspace.onSaveDraft() })
    expect(h.save.mock.calls[0][0]).toMatchObject({ uid: 'u1', existingId: null })
    expect(h.save.mock.calls[0][0].newId).toMatch(/^new-/)
    expect(h.at).toBe('?gen=gen1')
    expect(h.clear).toHaveBeenCalled()
    expect(h.workspace.generationId).toBe('gen1')
  })

  it('opens a saved timetable as it was, and saves over the same copy', async () => {
    h.gen = await savedCopy()
    h.save = vi.fn(async () => 'gen1')
    renderStudio('?gen=gen1')
    await waitFor(() => expect(h.workspace?.generationId).toBe('gen1'))
    // Opening is not a change.
    expect(h.workspace.dirtySinceSave).toBe(false)
    expect(h.draft.enabled).toBe(false)
    expect(h.workspace.blocks).toEqual(h.gen.output.blocks)
    expect(h.draft.state).toMatchObject({ languageName: 'Silozi', weekMode: 'exact' })
    expect(h.draft.state.subjects[0]).toMatchObject({ periodsPerWeek: 3, abbreviation: 'MINE', compulsory: true })

    act(() => h.workspace.onSetCell('Tuesday', 1, 'Mathematics'))
    expect(h.workspace.dirtySinceSave).toBe(true)
    await act(async () => { await h.workspace.onSaveDraft() })
    expect(h.save).toHaveBeenCalledTimes(1)
    expect(h.save.mock.calls[0][0].existingId).toBe('gen1')
  })

  it('keeps the open timetable and starts a clean one', async () => {
    h.gen = await savedCopy()
    h.save = vi.fn(async () => 'gen1')
    renderStudio('?gen=gen1')
    await waitFor(() => expect(h.workspace?.generationId).toBe('gen1'))
    act(() => h.workspace.onSetCell('Tuesday', 1, 'Mathematics'))
    await act(async () => { await h.workspace.onNewTimetable() })
    // The last change went to the saved copy first.
    expect(h.save.mock.calls[0][0].existingId).toBe('gen1')
    expect(h.at).toBe('')
    expect(screen.getByRole('button', { name: /Next: School day/ })).toBeInTheDocument()
    expect(h.draft.state).toMatchObject({ blocks: [], generationId: null, weekMode: 'activities' })
  })

  it('says so when a saved timetable does not open', async () => {
    renderStudio('?gen=gone')
    expect(await screen.findByRole('alert')).toHaveTextContent('That timetable did not open')
    await waitFor(() => expect(h.at).toBe(''))
  })
})
