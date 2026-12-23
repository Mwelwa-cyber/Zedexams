/**
 * ClassTimetableStudio — what a teacher has already done must survive:
 * a restored draft keeps its hand-set periods, "Edit setup" does not refill
 * the week, a locked double is refused, and an edit made while a save is
 * running is still saved.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ draft: null, workspace: null, save: null, toast: null, auto: null }))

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
}))
vi.mock('../../../engines/payment-engine/teacherDownloads', () => ({ requireTeacherDownload: () => true }))
vi.mock('../../../hooks/useLibraryAutoSave', () => ({ useLibraryAutoSave: (o) => { h.auto = o } }))
vi.mock('../../../hooks/draft/useDraftManager', () => ({ useDraftManager: (o) => { h.draft = o; return {} } }))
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

function renderRestored(over) {
  render(<MemoryRouter><ClassTimetableStudio /></MemoryRouter>)
  const saved = savedDraft(over)
  act(() => h.draft.onRestore(saved))
  return saved
}

beforeEach(() => {
  window.localStorage.clear()
  h.workspace = null
  h.save = vi.fn(async () => 'gen1')
  h.toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
})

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
    act(() => { saving = h.auto.onSave() })
    act(() => h.workspace.onSetCell('Tuesday', 2, 'Mathematics'))
    await act(async () => { finish('gen1'); await saving })
    expect(h.workspace.dirtySinceSave).toBe(true)
    h.save = vi.fn(async () => 'gen1')
    await act(async () => { await h.auto.onSave() })
    expect(h.workspace.dirtySinceSave).toBe(false)
  })
})
