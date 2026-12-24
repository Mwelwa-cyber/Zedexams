/**
 * The register workspace: the class and term up top, four tabs (with short
 * names on a phone), the week-by-week Term Summary, and finalising and locking,
 * which live in Term Summary and ask first. The data hook and the Firestore service are faked; every panel
 * under the tabs is the real one.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { buildTermDays, resolveTermInfo } from '../../../../utils/attendanceCalendarResolver'

const viewport = vi.hoisted(() => ({ mobile: false }))
vi.mock('../../../../shared/hooks/useIsMobile', () => ({ default: () => viewport.mobile }))

const hookState = vi.hoisted(() => ({ current: null }))
vi.mock('../../hooks/useClassRegister', () => ({ default: () => hookState.current }))
vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'teacher-1' }, userProfile: { displayName: 'Mahenga Mwelwa' }, isAdmin: false }),
}))
const setState = vi.hoisted(() => vi.fn(() => Promise.resolve()))
vi.mock('../../services/attendanceService', () => ({
  saveAttendanceTermSettings: vi.fn(() => Promise.resolve()),
  setAttendanceTermState: (...a) => setState(...a),
}))
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.mock('../../../../shared/components/Toast', () => ({ useToast: () => toast }))
// The paper sheet is an iframe built by the export service; it has its own spec.
vi.mock('./RegisterPaperPreview', () => ({ default: () => <div data-testid="paper-preview" /> }))
vi.mock('./RegisterPrintView', () => ({ default: () => <div data-testid="print-view" /> }))

import AttendanceWorkspace from './AttendanceWorkspace'

const TODAY = '2027-01-22'
const termInfo = resolveTermInfo({ term: 'Term 1', year: 2027 })
const REGISTER = { id: 'class-1', className: 'Grade 3', grade: '3', school: 'Jemareen Academy', classTeacherName: 'Mahenga Mwelwa', teacherUid: 'teacher-1' }

function makeHook(over = {}) {
  const roster = [
    { id: 'a', order: 1, fullName: 'Bwalya Banda', admissionNumber: 'ADM-001', gender: 'F', status: 'active' },
    { id: 'b', order: 2, fullName: 'Chanda Mulenga', admissionNumber: 'ADM-002', gender: 'M', status: 'active' },
  ]
  const days = buildTermDays({ termInfo, todayIso: TODAY }).map((d) => ({
    ...d,
    records: d.markable ? { a: { status: 'present' }, b: { status: 'present' } } : {},
  }))
  return {
    classId: 'class-1', termInfo, termId: '2027-T1', termState: 'draft', termDoc: null, termDocLoaded: true,
    termDayDocs: [], isEceClass: false, roster, rosterLoaded: true,
    days, daysWithRecords: days, todayIso: TODAY, hydrated: true, loadError: null,
    selectedDate: TODAY, setSelectedDate: vi.fn(), displayedRecords: days.find((d) => d.date === TODAY).records,
    saveState: 'saved', pendingCount: 0, pendingLearnerIds: new Set(), syncIssues: [],
    remoteEditNotice: null, dismissRemoteEditNotice: vi.fn(),
    setStatus: vi.fn(), setNote: vi.fn(), setStatusOn: vi.fn(), markAllPresent: vi.fn(() => 0),
    undoLast: vi.fn(), canUndo: false, retry: vi.fn(), saveNow: vi.fn(),
    resolveConflict: vi.fn(), retryRejected: vi.fn(), discardRejected: vi.fn(),
    ...over,
  }
}

function renderWorkspace(over) {
  hookState.current = makeHook(over)
  return render(
    <MemoryRouter>
      <AttendanceWorkspace register={REGISTER} termSelection={{ term: 'Term 1', year: 2027 }} />
    </MemoryRouter>,
  )
}

const tab = (name) => within(screen.getByRole('navigation', { name: 'Register sections' })).getByRole('button', { name })

beforeEach(() => vi.clearAllMocks())
afterEach(() => { viewport.mobile = false })

describe('AttendanceWorkspace', () => {
  it('says whose register this is: class, term, school, state, days, weeks and learners', () => {
    renderWorkspace()
    expect(screen.getByText('Grade 3')).toBeInTheDocument()
    expect(screen.getByText(/Term 1, 2027 · Jemareen Academy · Class teacher: Mahenga Mwelwa/)).toBeInTheDocument()
    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(screen.getByText(/teaching days/).textContent.replace(/\s+/g, ' ')).toBe('61 teaching days · 13 weeks')
    expect(screen.getByRole('link', { name: /2 learners from Class List/ })).toHaveAttribute('href', '/teacher/register/class-1/class-list')
  })

  it('has the four register tabs and shows one panel at a time', async () => {
    renderWorkspace()
    for (const name of ['Mark Attendance', 'Register Grid', 'Term Summary', 'Print & Export']) {
      expect(tab(name)).toBeInTheDocument()
    }
    await userEvent.click(tab('Mark Attendance'))
    expect(tab('Mark Attendance')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Mark all present' })).toBeInTheDocument()

    await userEvent.click(tab('Register Grid'))
    expect(screen.getAllByRole('group', { name: 'Choose a week' }).length).toBeGreaterThan(0)
    expect(screen.getByTestId('paper-preview')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark all present' })).not.toBeInTheDocument()

    await userEvent.click(tab('Print & Export'))
    expect(screen.getByTestId('print-view')).toBeInTheDocument()
  })

  it('shows short tab names on a phone, with the full name still read out', () => {
    viewport.mobile = true
    renderWorkspace()
    const mark = tab('Mark Attendance')
    expect(within(mark).getByText('Mark')).toBeInTheDocument()
    expect(within(tab('Term Summary')).getByText('Summary')).toBeInTheDocument()
  })

  it('Term Summary leads with the week table, then the finalise list; the older figures and settings stay one press away', async () => {
    renderWorkspace()
    await userEvent.click(tab('Term Summary'))
    expect(screen.getByTestId('term-week-table')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Before you finalise' })).toBeInTheDocument()
    const more = screen.getByText('More figures and register settings').closest('details')
    expect(more).not.toHaveAttribute('open')
    // Mid-term break and the warning level are still there, inside it.
    expect(within(more).getByText('Mid-term break')).toBeInTheDocument()
    expect(within(more).getByLabelText('Warn when attendance is below')).toBeInTheDocument()
  })

  it('counts learners in class now, and those who left apart; says nothing until the list has loaded', () => {
    const base = makeHook()
    const { unmount } = renderWorkspace({ roster: [...base.roster, { id: 'c', order: 3, fullName: 'Left Learner', status: 'transferred' }] })
    expect(screen.getByRole('link', { name: '✓ 2 learners from Class List' })).toBeInTheDocument()
    expect(screen.getByText('+ 1 who left')).toBeInTheDocument()
    unmount()
    renderWorkspace({ rosterLoaded: false, roster: [], hydrated: false })
    expect(screen.queryByText(/from Class List/)).not.toBeInTheDocument()
  })

  it('a failed load offers Try again', async () => {
    renderWorkspace({ hydrated: false, loadError: new Error('offline') })
    hookState.current = makeHook()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(tab('Mark Attendance')).toBeInTheDocument()
  })

  it('keeps Finalise off the marking page and in Term Summary, where it asks first', async () => {
    renderWorkspace()
    await userEvent.click(tab('Mark Attendance'))
    expect(screen.queryByRole('button', { name: 'Finalise term register' })).not.toBeInTheDocument()
    await userEvent.click(tab('Term Summary'))
    await userEvent.click(screen.getByRole('button', { name: 'Finalise term register' }))
    expect(screen.getByText('Finalise the Term 1 register?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Not yet' }))
    expect(setState).not.toHaveBeenCalled()
  })

  it('finalises on confirm, through the same service call as before', async () => {
    renderWorkspace()
    await userEvent.click(tab('Term Summary'))
    await userEvent.click(screen.getByRole('button', { name: 'Finalise term register' }))
    await userEvent.click(screen.getByRole('button', { name: 'Finalise register' }))
    expect(setState).toHaveBeenCalledWith(
      'class-1', 'teacher-1',
      { termId: '2027-T1', term: 'Term 1', year: 2027, teacherUid: 'teacher-1' },
      { state: 'submitted', reason: '' },
    )
  })

  it('will not lock a register that has a mark on a closed day', async () => {
    const base = makeHook()
    const closed = base.days.find((d) => !d.markable)
    const daysWithRecords = base.days.map((d) => (d === closed ? { ...d, records: { a: { status: 'present' } } } : d))
    renderWorkspace({ daysWithRecords, termState: 'submitted' })
    await userEvent.click(tab('Term Summary'))
    await userEvent.click(screen.getByRole('button', { name: 'Lock register' }))
    expect(screen.queryByText('Lock the Term 1 register?')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Before you finalise' })).toBeInTheDocument()
    expect(screen.getByText(/is not a teaching day but has 1 mark/)).toBeInTheDocument()
    expect(toast.error).toHaveBeenCalled()
    expect(setState).not.toHaveBeenCalled()
  })

  it('a finalised register can go back to draft or be locked, and locking says what is not marked', async () => {
    const base = makeHook()
    const daysWithRecords = base.days.map((d) => (d.date === '2027-01-13' ? { ...d, records: {} } : d))
    renderWorkspace({ daysWithRecords, termState: 'submitted' })
    expect(screen.getByText('Finalised')).toBeInTheDocument()
    await userEvent.click(tab('Term Summary'))
    expect(screen.getByRole('button', { name: 'Back to draft' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Finalise term register' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Lock register' }))
    const box = screen.getByRole('alertdialog')
    expect(within(box).getByText('1 school day not marked.')).toBeInTheDocument()
    expect(within(box).getByText(/The term runs until/)).toBeInTheDocument()
    expect(box).toHaveTextContent('only ZedExams support can reopen it')
    expect(setState).not.toHaveBeenCalled()
    await userEvent.click(within(box).getByRole('button', { name: 'Lock register' }))
    expect(setState).toHaveBeenCalledWith('class-1', 'teacher-1', expect.anything(), { state: 'locked', reason: '' })
  })

  it('a locked register offers a way to ask for it back, naming the class and term only', () => {
    renderWorkspace({ termState: 'locked' })
    const link = screen.getByRole('link', { name: 'Ask ZedExams support to reopen it' })
    expect(decodeURIComponent(link.getAttribute('href'))).toContain('Grade 3, Term 1 2027')
  })

  it('never promises a headteacher review', async () => {
    const { container } = renderWorkspace({ termState: 'submitted' })
    await userEvent.click(tab('Term Summary'))
    expect(container.textContent).not.toMatch(/headteacher|for review/i)
  })
})
