/**
 * ClassRegisterDetail — Delete and Restore on a class page.
 *
 * A class could only be archived. The page now offers Delete (permanent,
 * behind a confirm that says it can't be undone) beside Archive, and an
 * archived class shows Restore in place of Archive.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import ClassRegisterDetail from './ClassRegisterDetail'

const navigateMock = vi.fn()
vi.mock('react-router-dom', async (importActual) => ({
  ...(await importActual()),
  useNavigate: () => navigateMock,
}))

const getRegisterMock = vi.fn()
const deleteMock = vi.fn(() => Promise.resolve())
const archiveMock = vi.fn(() => Promise.resolve())
const unarchiveMock = vi.fn(() => Promise.resolve())
vi.mock('../../../utils/classRegister', () => ({
  getRegister: (...a) => getRegisterMock(...a),
  archiveRegister: (...a) => archiveMock(...a),
  unarchiveRegister: (...a) => unarchiveMock(...a),
  deleteRegister: (...a) => deleteMock(...a),
  deleteRegisterErrorMessage: (err) => `msg:${err?.details?.code}`,
  updateRegister: vi.fn(() => Promise.resolve()),
}))

// The tab bodies read Firestore; this spec is about the header actions.
vi.mock('../../classList/index', () => ({ ClassListPanel: () => null }))
vi.mock('../components/AttendanceTab', () => ({ default: () => null }))
vi.mock('../components/MarkSchedulesTab', () => ({ default: () => null }))
vi.mock('../components/ReportsTab', () => ({ default: () => null }))
vi.mock('../components/SbaTab', () => ({ default: () => null }))
vi.mock('../components/AssessmentResultsTab', () => ({ default: () => null }))
vi.mock('../components/ProgressTab', () => ({ default: () => null }))
vi.mock('../lib/promoteClass', () => ({ promoteClass: vi.fn() }))

const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const CLASS = { id: 'c1', className: 'Grade 4 Blue', grade: '4', year: 2026, term: 'Term 1', learnerCount: 30, status: 'active', teacherUid: 'teacher-1' }

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/teacher/register/c1']}>
      <Routes><Route path="/teacher/register/:classId" element={<ClassRegisterDetail />} /></Routes>
    </MemoryRouter>,
  )
}

describe('ClassRegisterDetail — Delete class', () => {
  beforeEach(() => vi.clearAllMocks())

  it('deletes only after the confirm, then returns to the class list', async () => {
    getRegisterMock.mockResolvedValueOnce(CLASS)
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    expect(deleteMock).not.toHaveBeenCalled()
    const dialog = screen.getByRole('alertdialog')
    expect(within(dialog).getByText('Delete Grade 4 Blue?')).toBeInTheDocument()
    expect(within(dialog).getByText(/can.t be undone/i)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Delete class' }))
    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith('c1'))
    expect(navigateMock).toHaveBeenCalledWith('/teacher/register')
  })

  it('stays on the page with the server reason when delete is refused', async () => {
    getRegisterMock.mockResolvedValueOnce(CLASS)
    deleteMock.mockRejectedValueOnce({ details: { code: 'ATTENDANCE_LOCKED' } })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete class' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('msg:ATTENDANCE_LOCKED'))
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('keeps Archive for an active class', async () => {
    getRegisterMock.mockResolvedValueOnce(CLASS)
    renderPage()
    expect(await screen.findByRole('button', { name: 'Archive' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument()
  })

  it('an archived class shows Restore instead of Archive', async () => {
    getRegisterMock.mockResolvedValueOnce({ ...CLASS, status: 'archived' })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Restore' }))
    expect(unarchiveMock).toHaveBeenCalledWith('c1')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument())
  })
})

describe('ClassRegisterDetail: a class that does not open', () => {
  beforeEach(() => vi.clearAllMocks())

  it('a refused or missing class says it was deleted or is another account’s', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    getRegisterMock.mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'permission-denied' }))
    renderPage()
    expect(await screen.findByText('This class was deleted, or it belongs to another account.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('a failed connection offers Try again and never says the class is gone', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    getRegisterMock.mockRejectedValueOnce(Object.assign(new Error('offline'), { code: 'unavailable' }))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText(/deleted/)).not.toBeInTheDocument()
  })
})
