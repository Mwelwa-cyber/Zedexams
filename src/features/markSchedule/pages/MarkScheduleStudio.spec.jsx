import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import MarkScheduleStudio from './MarkScheduleStudio.jsx'

// Mark Schedule Studio UI overhaul — behaviour pins:
//   (a) CBC arrives pre-selected, so the grade select is live on first render
//   (b) the standalone Subject select is gone (per-column subjects only)
//   (c) live Total / % / Pos columns use dense ranking (ties share a place)
//   (d) Import from Class List fills rows from a register's active roster
//       and never wipes an already-typed row
//   (e) the Download menu lists the three exports, disabled with no artifact
//   (f) a mark above the maximum stays as typed, in red, and is counted nowhere
//   (g) term, year, next opening date and subjects start from the calendar and
//       the class
//   (h) a saved schedule opens at ?gen= and saves over itself
//
// Mocking follows HomeworkStudio.spec.jsx: everything firebase-backed is
// stubbed so the studio renders in jsdom; the REAL StudioCurriculumSelector
// runs (its syllabus data hooks are mocked) because (a)/(b) are about it.

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'teacher-1' }, userProfile: { teacherPlan: 'pro' }, isAdmin: false }),
}))
vi.mock('../../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: { featureFlags: {} } }),
}))

// Universal Draft Manager (PlatformSettings + Firestore) — stubbed idle.
const h = vi.hoisted(() => ({ draft: null }))
vi.mock('../../../hooks/draft/useDraftManager', () => ({
  useDraftManager: (opts) => {
    h.draft = opts
    return {
      status: 'idle',
      savedAt: null,
      online: true,
      clear: vi.fn(() => Promise.resolve()),
      clearMatching: vi.fn(() => Promise.resolve()),
    }
  },
}))
vi.mock('../../../shared/components/DraftRecoveryPrompt', () => ({ default: () => null }))
vi.mock('../../../shared/components/DraftStatusIndicator', () => ({ default: () => null }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/Toast', () => ({
  useToast: () => ({ info: vi.fn(), success: vi.fn(), error: vi.fn() }),
}))

// Library persistence + exports — firebase/docx heavy, not under test.
vi.mock('../../../utils/teacherLibraryService', () => ({
  saveMarkScheduleGeneration: vi.fn(async ({ existingId }) => existingId || 'gen-1'),
  getGeneration: vi.fn(async () => null),
  newGenerationId: () => 'gen-1',
  isFreePlanTeacher: () => false,
}))
vi.mock('../../../engines/export-engine/markScheduleToDocx', () => ({ downloadMarkScheduleDocx: vi.fn() }))
vi.mock('../../../engines/export-engine/markScheduleToXlsx', () => ({ downloadMarkScheduleXlsx: vi.fn() }))
vi.mock('../../../engines/export-engine/reportCardsToDocx', () => ({ downloadReportCardsDocx: vi.fn() }))
vi.mock('../../../utils/downloadFilename', () => ({ buildDownloadName: vi.fn(() => 'file') }))
vi.mock('../components/MarkScheduleView', () => ({
  default: () => <div data-testid="schedule-view" />,
}))

// Class Register data layer (firebase) — the import flow under test drives
// these mocks.
vi.mock('../../../utils/classRegister', () => ({ listTeacherRegisters: vi.fn() }))
vi.mock('../../../utils/classRoster', () => ({ listRoster: vi.fn() }))

// The REAL StudioCurriculumSelector renders; only its syllabus-backed data
// hooks (firebase-fed) are stubbed. available: null = "availability unknown,
// offer the full grade list" — the selector's documented fallback.
vi.mock('../../../shared/hooks/useAvailableGrades.js', () => ({
  useAvailableGrades: () => ({ available: null, loading: false }),
}))
vi.mock('../../../shared/hooks/useSubjectsForGrade.js', () => ({
  useSubjectsForGrade: () => ({ subjects: [], loading: false }),
}))
vi.mock('../../../shared/hooks/useSubjectTopics.js', () => ({
  useSubjectTopics: () => ({ topics: [], loading: false, error: null }),
}))
vi.mock('../../../shared/hooks/useSubtopicDetail.js', () => ({
  useSubtopicDetail: () => ({ subtopicRow: null }),
}))

let address = ''
function Address() { address = useLocation().search; return null }

async function renderStudio(at = '/teacher/generate/mark-schedule') {
  const view = render(
    <MemoryRouter initialEntries={[at]}>
      <MarkScheduleStudio />
      <Address />
    </MemoryRouter>,
  )
  // Flush the fire-and-forget registers fetch so no state lands outside act.
  await act(async () => {})
  return view
}

afterEach(() => { vi.useRealTimers() })
beforeEach(async () => {
  vi.clearAllMocks()
  window.localStorage.clear()
  // A school day in Term 3. Only the date is frozen; timers run as usual.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-12T08:00:00'))
  const { listTeacherRegisters } = await import('../../../utils/classRegister')
  listTeacherRegisters.mockResolvedValue([])
})

describe('MarkScheduleStudio — overhauled UI', () => {
  it('pre-selects CBC so the grade select is enabled immediately on first render', async () => {
    await renderStudio()

    const cbc = screen.getByRole('radio', { name: /CBC/ })
    expect(cbc).toHaveAttribute('aria-checked', 'true')

    const gradeSelect = screen.getByLabelText('Class / Grade')
    expect(gradeSelect).not.toBeDisabled()
    // Live cascade: the placeholder is the ready state, never the disabled chain.
    expect(gradeSelect.options[0].textContent).toBe('Select class…')
    expect(screen.queryByText('Choose a curriculum first…')).toBeNull()
  })

  it('renders no standalone Subject select (per-column subjects only)', async () => {
    await renderStudio()

    expect(screen.queryByRole('combobox', { name: 'Subject' })).toBeNull()
    expect(screen.queryByLabelText('Subject', { exact: true })).toBeNull()
    // The per-column subject chips are still there.
    expect(screen.getAllByLabelText('Subject name').length).toBeGreaterThan(0)
  })

  it('shows live Total / % / Pos cells with dense ranking (ties share a position)', async () => {
    await renderStudio()

    fireEvent.change(screen.getByLabelText('Pupil 1 name'), { target: { value: 'Alice' } })
    fireEvent.change(screen.getByLabelText('Pupil 2 name'), { target: { value: 'Bob' } })
    fireEvent.change(screen.getByLabelText('Pupil 3 name'), { target: { value: 'Carol' } })

    fireEvent.change(screen.getByLabelText('Alice MATHEMATICS mark'), { target: { value: '80' } })
    fireEvent.change(screen.getByLabelText('Bob MATHEMATICS mark'), { target: { value: '80' } })
    fireEvent.change(screen.getByLabelText('Carol MATHEMATICS mark'), { target: { value: '10' } })

    // Five subjects to start with, all out of 100.
    expect(screen.getByText('Total /500')).toBeInTheDocument()
    expect(screen.getByTestId('pupil-total-0')).toHaveTextContent('80')
    expect(screen.getByTestId('pupil-percent-0')).toHaveTextContent('16%')
    // Dense ranking: Alice and Bob tie on 80 and SHARE position 1; Carol is 2.
    expect(screen.getByTestId('pupil-pos-0')).toHaveTextContent('1')
    expect(screen.getByTestId('pupil-pos-1')).toHaveTextContent('1')
    expect(screen.getByTestId('pupil-pos-2')).toHaveTextContent('2')
    // A blank-name row shows no computed values.
    expect(screen.getByTestId('pupil-pos-3')).toHaveTextContent('–')
  })

  it('imports a class list: active learners fill rows in order, typed rows are kept', async () => {
    const { listTeacherRegisters } = await import('../../../utils/classRegister')
    const { listRoster } = await import('../../../utils/classRoster')
    listTeacherRegisters.mockResolvedValue([
      {
        id: 'reg-1',
        className: '4 Blue',
        grade: '4',
        year: '2026',
        school: 'Kabulonga Primary',
        learnerCount: 3,
        status: 'active',
      },
    ])
    listRoster.mockResolvedValue([
      { id: 'l1', fullName: 'Bwalya Mwansa', status: 'active', order: 1 },
      { id: 'l2', fullName: 'Chanda Zulu', status: 'inactive', order: 2 },
      { id: 'l3', fullName: 'Mutale Banda', status: 'active', order: 3 },
    ])

    await renderStudio()

    // A row the teacher already typed must survive the import.
    fireEvent.change(screen.getByLabelText('Pupil 1 name'), { target: { value: 'Alice' } })

    // The button carries the learner-count badge once registers load.
    const importBtn = await screen.findByRole('button', { name: /Import from Class List · 3/ })
    fireEvent.click(importBtn)

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /4 Blue/ }))

    await waitFor(() => {
      const names = screen.getAllByPlaceholderText('Full name').map((i) => i.value)
      // Blank rows are replaced, the named row is kept first, active learners
      // (never the inactive Chanda) append in register order.
      expect(names).toEqual(['Alice', 'Bwalya Mwansa', 'Mutale Banda'])
    })
    expect(listRoster).toHaveBeenCalledWith('reg-1')
    // Modal closed after a successful import.
    expect(screen.queryByRole('dialog')).toBeNull()
    // Header seeding: empty school + default grade picked up from the register.
    expect(screen.getByLabelText('Class / Grade')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Kabulonga Primary')).toBeInTheDocument()
  })

  it('lists the three exports in the Download menu, disabled while there is no artifact', async () => {
    await renderStudio()

    fireEvent.click(screen.getByRole('button', { name: 'Download' }))

    const excel = screen.getByRole('menuitem', { name: /Excel \(live formulas\)/ })
    const word = screen.getByRole('menuitem', { name: /Word \(landscape\)/ })
    const cards = screen.getByRole('menuitem', { name: /Report cards \(\.docx\)/ })
    for (const item of [excel, word, cards]) {
      expect(item).toBeDisabled()
      expect(item).toHaveAttribute('title', 'Add pupils and marks first')
    }
    // Save to library is the standalone primary, disabled the same way.
    expect(screen.getByRole('button', { name: 'Save to My Library' })).toBeDisabled()
  })

  it('keeps a mark typed during a save marked as unsaved', async () => {
    const { saveMarkScheduleGeneration } = await import('../../../utils/teacherLibraryService')
    let finish
    saveMarkScheduleGeneration.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    await renderStudio()
    fireEvent.change(screen.getByLabelText('Pupil 1 name'), { target: { value: 'Alice' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save to My Library' }))
    fireEvent.change(screen.getByLabelText('Alice MATHEMATICS mark'), { target: { value: '20' } })
    await act(async () => { finish('gen-1') })
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
  })

  it('after Clear all, a late save does not claim the new schedule, and the picked grade stays', async () => {
    const { saveMarkScheduleGeneration } = await import('../../../utils/teacherLibraryService')
    let finish
    saveMarkScheduleGeneration.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    await renderStudio()
    fireEvent.change(screen.getByLabelText('Class / Grade'), { target: { value: 'Grade 6' } })
    fireEvent.change(screen.getByLabelText('Pupil 1 name'), { target: { value: 'Alice' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save to My Library' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start new' }))
    await act(async () => { finish('gen-old') })

    fireEvent.change(screen.getByLabelText('Pupil 1 name'), { target: { value: 'Bob' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save to My Library' }))
    await act(async () => {})
    const { existingId, artifact } = saveMarkScheduleGeneration.mock.calls[1][0]
    expect(existingId).toBeNull()
    expect(artifact.header.grade).toBe('G6')
  })

  it('keeps a mark above the maximum as typed, in red, and counts it nowhere', async () => {
    const { saveMarkScheduleGeneration } = await import('../../../utils/teacherLibraryService')
    await renderStudio()
    fireEvent.change(screen.getByLabelText('Pupil 1 name'), { target: { value: 'Alice' } })
    fireEvent.change(screen.getByLabelText('Alice ENGLISH mark'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Alice MATHEMATICS mark'), { target: { value: '850' } })

    const box = screen.getByLabelText('Alice MATHEMATICS mark')
    expect(box).toHaveValue('850')
    expect(box).toHaveAttribute('aria-invalid', 'true')
    expect(box).toHaveAccessibleDescription('The highest is 100')
    expect(screen.getByRole('alert')).toHaveTextContent(/1 mark in red needs correcting. It is not counted/i)
    expect(screen.getByTestId('pupil-total-0')).toHaveTextContent('40')

    // The rest of the schedule still saves, without it.
    fireEvent.click(screen.getByRole('button', { name: 'Save to My Library' }))
    await act(async () => {})
    const { artifact } = saveMarkScheduleGeneration.mock.calls[0][0]
    expect(artifact.pupils[0]).toMatchObject({ marks: { s1: 40 }, total: 40 })
    expect(artifact.pupils[0].marks).not.toHaveProperty('s2')

    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    expect(screen.getByRole('menuitem', { name: /Word \(landscape\)/ })).toBeDisabled()
    // Corrected: counted, and downloads are back.
    fireEvent.change(box, { target: { value: '85' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByTestId('pupil-total-0')).toHaveTextContent('125')
  })

  it('points at marks above a lowered maximum and holds the downloads back', async () => {
    await renderStudio()
    fireEvent.change(screen.getByLabelText('Pupil 1 name'), { target: { value: 'Alice' } })
    fireEvent.change(screen.getByLabelText('Alice MATHEMATICS mark'), { target: { value: '20' } })
    fireEvent.change(screen.getAllByLabelText('Maximum marks')[1], { target: { value: '10' } })
    expect(screen.getByRole('alert')).toHaveTextContent(/1 mark in red/i)
    expect(screen.getByLabelText('Alice MATHEMATICS mark')).toHaveValue('20')
    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    expect(screen.getByRole('menuitem', { name: /Word \(landscape\)/ })).toBeDisabled()
  })

  it('starts on the calendar term, and the opening date follows until the teacher writes one', async () => {
    await renderStudio()
    expect(screen.getByLabelText('Term')).toHaveValue('3')
    expect(screen.getByLabelText('Year')).toHaveValue('2026')
    const opens = screen.getByLabelText(/Next term opens/)
    expect(opens).toHaveValue('11 January 2027')
    fireEvent.change(screen.getByLabelText('Term'), { target: { value: '2' } })
    expect(opens).toHaveValue('7 September 2026')
    fireEvent.change(opens, { target: { value: 'Monday' } })
    fireEvent.change(screen.getByLabelText('Term'), { target: { value: '3' } })
    expect(opens).toHaveValue('Monday')
  })

  it('bringing in a class fills the class box, its subjects and, from another year, its term', async () => {
    const { listTeacherRegisters } = await import('../../../utils/classRegister')
    const { listRoster } = await import('../../../utils/classRoster')
    listTeacherRegisters.mockResolvedValue([
      { id: 'reg-1', className: '5A', grade: '5', year: 2025, term: 'Term 2', learnerCount: 1, status: 'active' },
    ])
    listRoster.mockResolvedValue([{ id: 'l1', fullName: 'Bwalya Mwansa', status: 'active' }])
    await renderStudio()
    fireEvent.click(await screen.findByRole('button', { name: /Import from Class List/ }))
    fireEvent.click(await screen.findByRole('button', { name: /5A/ }))
    await waitFor(() => expect(screen.getByLabelText('Class / Grade')).toHaveValue('Grade 5'))
    expect(screen.getByLabelText('Term')).toHaveValue('2')
    expect(screen.getByLabelText('Year')).toHaveValue('2025')
    await waitFor(() => expect(screen.getAllByLabelText('Subject name').map((i) => i.value)).toContain('EXPR ARTS'))
    expect(new Set(screen.getAllByLabelText('Maximum marks').map((i) => i.value))).toEqual(new Set(['100']))
  })

  it('opens a saved schedule at ?gen= and saves changes over the same copy', async () => {
    const { getGeneration, saveMarkScheduleGeneration } = await import('../../../utils/teacherLibraryService')
    getGeneration.mockResolvedValue({
      id: 'gen-9', tool: 'mark_schedule', status: 'complete', ownerUid: 'teacher-1',
      output: {
        header: { school: 'Kabwe', grade: 'G5', term: 1, year: '2026', nextTermOpens: '' },
        subjects: [{ key: 's1', label: 'MATHS', max: 25 }],
        pupils: [
          { id: 'a', name: 'Alice', marks: { s1: 20 }, total: 20, position: 1, sn: 1, comment: 'My own words.' },
          { id: 'b', name: 'Bob', marks: {}, total: 0, position: 2, sn: 2, comment: '' },
        ],
      },
    })
    await renderStudio('/teacher/generate/mark-schedule?gen=gen-9')
    expect(await screen.findByLabelText('Alice MATHS mark')).toHaveValue('20')
    expect(screen.getByLabelText('Alice comment')).toHaveValue('My own words.')
    expect(screen.getByLabelText('Bob MATHS mark')).toHaveValue('') // blank, not 0
    expect(screen.getByTestId('pupil-pos-1')).toHaveTextContent('–')
    expect(screen.getByLabelText('Class / Grade')).toHaveValue('Grade 5')
    expect(screen.getByLabelText('Term')).toHaveValue('1')
    // Opening changes nothing, and the draft of another schedule is left alone.
    expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled()
    expect(h.draft.enabled).toBe(false)

    fireEvent.change(screen.getByLabelText('Alice MATHS mark'), { target: { value: '22' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await act(async () => {})
    expect(saveMarkScheduleGeneration).toHaveBeenCalledTimes(1)
    expect(saveMarkScheduleGeneration.mock.calls[0][0]).toMatchObject({ existingId: 'gen-9' })
    expect(saveMarkScheduleGeneration.mock.calls[0][0].artifact.pupils[0].marks.s1).toBe(22)

    // A new schedule gets a copy of its own.
    fireEvent.click(screen.getByRole('button', { name: 'New schedule' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start new' }))
    expect(address).toBe('')
    expect(screen.queryByDisplayValue('Alice')).toBeNull()
    fireEvent.change(screen.getByLabelText('Pupil 1 name'), { target: { value: 'Carol' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save to My Library' }))
    await act(async () => {})
    expect(saveMarkScheduleGeneration.mock.calls[1][0].existingId).toBeNull()
    expect(address).toBe('?gen=gen-1')
  })

  it('says so when the saved schedule cannot be opened, or is another teacher’s', async () => {
    const { getGeneration } = await import('../../../utils/teacherLibraryService')
    getGeneration.mockResolvedValue({ id: 'gen-9', tool: 'mark_schedule', ownerUid: 'someone', output: { pupils: [{ name: 'Alice' }] } })
    await renderStudio('/teacher/generate/mark-schedule?gen=gen-9')
    expect(await screen.findByRole('alert')).toHaveTextContent('did not open')
    expect(screen.queryByDisplayValue('Alice')).toBeNull()
  })
})
