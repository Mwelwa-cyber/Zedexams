/**
 * ClassRegisterDetail — Delete and Restore on a class page.
 *
 * A class could only be archived. The page now offers Delete (permanent,
 * behind a confirm that says it can't be undone) beside Archive, and an
 * archived class shows Restore in place of Archive.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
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
const promoteMock = vi.fn(() => Promise.resolve({ id: 'c2', fields: { className: '5 Eagles' }, added: 30, leftBehind: 0 }))
vi.mock('../lib/promoteClass', () => ({ promoteClass: (...a) => promoteMock(...a) }))
const viewport = vi.hoisted(() => ({ mobile: false }))
vi.mock('../../../shared/hooks/useIsMobile', () => ({ default: () => viewport.mobile }))

const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const CLASS = { id: 'c1', className: 'Grade 4 Blue', grade: '4', year: 2026, term: 'Term 1', learnerCount: 30, status: 'active', teacherUid: 'teacher-1' }

function renderPage(path = '/teacher/register/c1') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/teacher/register/:classId/:tab?" element={<ClassRegisterDetail />} /></Routes>
    </MemoryRouter>,
  )
}

describe('ClassRegisterDetail — slow connection', () => {
  beforeEach(() => vi.clearAllMocks())

  it('opens the class saved on this device while the server is still answering', async () => {
    let answer
    getRegisterMock.mockImplementationOnce((_id, { onSaved }) => {
      onSaved(CLASS)
      return new Promise((resolve) => { answer = resolve })
    })
    renderPage()
    expect(await screen.findByText('Grade 4 Blue')).toBeInTheDocument()
    answer({ ...CLASS, className: 'Grade 4 Green' })
    expect(await screen.findByText('Grade 4 Green')).toBeInTheDocument()
  })

  it('keeps the saved class on screen when the server never answers, unless the class is gone', async () => {
    getRegisterMock.mockImplementationOnce(async (_id, { onSaved }) => { onSaved(CLASS); throw new Error('unavailable') })
    renderPage()
    expect(await screen.findByText('Grade 4 Blue')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says a deleted class is not found even when a copy is saved here', async () => {
    getRegisterMock.mockImplementationOnce(async (_id, { onSaved }) => {
      onSaved(CLASS)
      throw Object.assign(new Error('no'), { code: 'permission-denied' })
    })
    renderPage()
    expect(await screen.findByText('Class not found')).toBeInTheDocument()
  })
})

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

  it('a class with a locked register offers Archive instead', async () => {
    getRegisterMock.mockResolvedValueOnce(CLASS)
    deleteMock.mockRejectedValueOnce({ details: { code: 'ATTENDANCE_LOCKED' } })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete class' }))
    expect(await screen.findByText('This class can’t be deleted')).toBeInTheDocument()
    expect(toast.error).not.toHaveBeenCalled()
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Archive class' }))
    expect(archiveMock).toHaveBeenCalledWith('c1')
  })

  it('stays on the page with the server reason when delete is refused', async () => {
    getRegisterMock.mockResolvedValueOnce(CLASS)
    deleteMock.mockRejectedValueOnce({ details: { code: 'NOT_OWNER' } })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete class' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('msg:NOT_OWNER'))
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
    const again = await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByText(/deleted/)).not.toBeInTheDocument()
    // It loads the class again, without reloading the whole page.
    getRegisterMock.mockResolvedValueOnce(CLASS)
    await userEvent.click(again)
    expect(await screen.findByRole('heading', { name: 'Grade 4 Blue' })).toBeInTheDocument()
  })
})

describe('ClassRegisterDetail: moving a class up', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the new name first and lets the teacher change it', async () => {
    getRegisterMock.mockResolvedValueOnce({ ...CLASS, className: '4 Blue' })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: /Move class up/ }))
    const name = screen.getByLabelText('Name of the new class')
    expect(name).toHaveValue('5 Blue')
    await user.clear(name)
    expect(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Move class up' })).toBeDisabled()
    await user.type(name, '5 Eagles')
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Move class up' }))
    expect(promoteMock).toHaveBeenCalledWith(expect.anything(), 'teacher-1', { className: '5 Eagles' })
  })
})

describe('ClassRegisterDetail: on a phone', () => {
  beforeEach(() => { vi.clearAllMocks(); viewport.mobile = true })
  afterEach(() => { viewport.mobile = false })

  it('daily tabs keep one title line, with the class settings in one menu', async () => {
    getRegisterMock.mockResolvedValueOnce(CLASS)
    const user = userEvent.setup()
    renderPage('/teacher/register/c1/attendance')
    const more = await screen.findByRole('button', { name: 'More for this class' })
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Term')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Attendance' })).toHaveAttribute('aria-current', 'page')
    await user.click(more)
    for (const name of [/Edit class/, /Move class up/, 'Archive', 'Delete']) {
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
    }
    await user.click(screen.getByRole('menuitem', { name: /Change term or year/ }))
    expect(screen.getByLabelText('Term')).toHaveValue('Term 1')
  })

  it('the Class List tab still shows them all', async () => {
    getRegisterMock.mockResolvedValueOnce(CLASS)
    renderPage('/teacher/register/c1/class-list')
    expect(await screen.findByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.getByLabelText('Term')).toBeInTheDocument()
  })
})
