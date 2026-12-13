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

const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const ACTIVE = [{ id: 'a1', className: 'Grade 4 Blue', grade: '4', year: 2026, learnerCount: 30, status: 'active' }]
const ARCHIVED = [{ id: 'x1', className: 'Grade 3 Old', grade: '3', year: 2025, learnerCount: 25, status: 'archived' }]

function setup() {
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
