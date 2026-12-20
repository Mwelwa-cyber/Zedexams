/**
 * ClassRegisterList — the archived-classes section.
 *
 * Archive promised "You can restore it later", but nothing listed archived
 * classes, so an archived class could be neither restored nor removed. The
 * section lists them with Restore and Delete; Delete is permanent and goes
 * through a confirm dialog before deleteRegister is called.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import ClassRegisterList from './ClassRegisterList'

const listMock = vi.fn()
const unarchiveMock = vi.fn(() => Promise.resolve())
const deleteMock = vi.fn(() => Promise.resolve())
vi.mock('../../../utils/classRegister', () => ({
  listTeacherRegisters: (...a) => listMock(...a),
  unarchiveRegister: (...a) => unarchiveMock(...a),
  deleteRegister: (...a) => deleteMock(...a),
  deleteRegisterErrorMessage: (err) => `msg:${err?.details?.code}`,
}))

// A stable user object, as the real AuthContext provides — a fresh object
// per render would re-run the load effects.
const AUTH = { currentUser: { uid: 'teacher-1' } }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => AUTH }))

// The card's learner count is read live from the roster (read-only count).
const countMock = vi.fn()
vi.mock('../../../utils/classRoster', () => ({
  countActiveRoster: (...a) => countMock(...a),
}))

const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
const seoTitles = []
vi.mock('../../../shared/components/SeoHelmet', () => ({
  default: ({ title }) => { seoTitles.push(title); return null },
}))

const ACTIVE = [{ id: 'a1', className: 'Grade 4 Blue', grade: '4', year: 2026, learnerCount: 30, status: 'active' }]
const ARCHIVED = [{ id: 'x1', className: 'Grade 3 Old', grade: '3', year: 2025, learnerCount: 25, status: 'archived' }]

function setup() {
  countMock.mockImplementation((id) => Promise.resolve(id === 'a1' ? 30 : 0))
  listMock.mockImplementation((_uid, { status }) => Promise.resolve(status === 'archived' ? ARCHIVED : ACTIVE))
  render(<MemoryRouter><ClassRegisterList /></MemoryRouter>)
}

async function openArchived(user) {
  await waitFor(() => expect(screen.getByText('Grade 4 Blue')).toBeInTheDocument())
  await user.click(screen.getByRole('button', { name: /archived classes/i }))
  await waitFor(() => expect(screen.getByText('Grade 3 Old')).toBeInTheDocument())
}

describe('ClassRegisterList — archived classes', () => {
  beforeEach(() => vi.clearAllMocks())

  it('does not load archived classes until the section is opened', async () => {
    setup()
    await waitFor(() => expect(screen.getByText('Grade 4 Blue')).toBeInTheDocument())
    expect(listMock).toHaveBeenCalledTimes(1)
    expect(listMock).toHaveBeenCalledWith('teacher-1', expect.objectContaining({ status: 'active' }))
  })

  it('restores an archived class back into the active list', async () => {
    const user = userEvent.setup()
    setup()
    await openArchived(user)
    await user.click(screen.getByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(unarchiveMock).toHaveBeenCalledWith('x1'))
    expect(screen.getAllByText('Grade 3 Old')).toHaveLength(1)
  })

  it('deletes only after the confirm dialog, then drops the row', async () => {
    const user = userEvent.setup()
    setup()
    await openArchived(user)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(deleteMock).not.toHaveBeenCalled()
    const dialog = screen.getByRole('alertdialog')
    expect(within(dialog).getByText(/can.t be undone/i)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Delete class' }))
    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith('x1'))
    await waitFor(() => expect(screen.queryByText('Grade 3 Old')).not.toBeInTheDocument())
  })

  it('cancelling the dialog deletes nothing', async () => {
    const user = userEvent.setup()
    setup()
    await openArchived(user)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))
    expect(deleteMock).not.toHaveBeenCalled()
    expect(screen.getByText('Grade 3 Old')).toBeInTheDocument()
  })

  it('keeps the row and shows the server reason when delete is refused', async () => {
    deleteMock.mockRejectedValueOnce({ details: { code: 'ATTENDANCE_LOCKED' } })
    const user = userEvent.setup()
    setup()
    await openArchived(user)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete class' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('msg:ATTENDANCE_LOCKED'))
    expect(screen.getByText('Grade 3 Old')).toBeInTheDocument()
  })
})

describe('ClassRegisterList — card details', () => {
  beforeEach(() => { vi.clearAllMocks(); seoTitles.length = 0 })

  it('calls the tab "Class List", like the page heading', async () => {
    setup()
    await waitFor(() => expect(screen.getByText('Grade 4 Blue')).toBeInTheDocument())
    expect(seoTitles.at(-1)).toBe('Class List')
    expect(screen.getByRole('heading', { level: 1, name: 'Class List' })).toBeInTheDocument()
  })

  it('asks for the list cache-first, so a slow server does not hold the page', async () => {
    setup()
    await waitFor(() => expect(screen.getByText('Grade 4 Blue')).toBeInTheDocument())
    expect(listMock).toHaveBeenCalledWith('teacher-1', expect.objectContaining({ status: 'active', preferCache: true }))
  })

  it('shows the learners actually on the roster, not a stale stored count', async () => {
    // The stored count says 0; the roster has 1 learner — what the class page shows.
    listMock.mockResolvedValue([{ id: 'g3', className: 'Grade 3', grade: '3', term: 'Term 1', year: 2027, learnerCount: 0, status: 'active' }])
    countMock.mockResolvedValue(1)
    render(<MemoryRouter><ClassRegisterList /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('1 learner')).toBeInTheDocument())
    expect(screen.queryByText('0 learners')).not.toBeInTheDocument()
    expect(countMock).toHaveBeenCalledWith('g3')
  })

  it('falls back to the stored count when the live count cannot be read', async () => {
    listMock.mockResolvedValue(ACTIVE)
    countMock.mockRejectedValue(new Error('offline'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(<MemoryRouter><ClassRegisterList /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('30 learners')).toBeInTheDocument())
    warn.mockRestore()
  })

  it('says it is counting while the live count is on its way', async () => {
    listMock.mockResolvedValue(ACTIVE)
    countMock.mockReturnValue(new Promise(() => {}))
    render(<MemoryRouter><ClassRegisterList /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('Counting learners…')).toBeInTheDocument())
  })

  it('tells the teacher the list is still loading while the skeleton is up', async () => {
    listMock.mockReturnValue(new Promise(() => {}))
    render(<MemoryRouter><ClassRegisterList /></MemoryRouter>)
    expect(screen.getByRole('status')).toHaveTextContent('Loading your classes')
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent('Still loading your classes'),
      { timeout: 4000 },
    )
  })
})
