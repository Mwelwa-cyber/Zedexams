/**
 * ClassListWorkspace — "Save and add another" on the Add a learner pop-up.
 *
 * The pop-up stays open for the next learner after a save. The one time it
 * does not is when the class already has marking records this term: the offer
 * to bring the new learner into those records is about THAT learner, so it
 * comes first.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import ClassListWorkspace from './ClassListWorkspace'

vi.mock('../../../shared/hooks/useIsMobile', () => ({ default: () => false }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'teacher-1' }, userProfile: { teacherPlan: 'pro' }, isAdmin: false }),
}))
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))

const addRosterEntry = vi.fn()
vi.mock('../../../utils/classRoster', () => ({
  subscribeRoster: (_classId, onRows) => { onRows([]); return () => {} },
  addRosterEntry: (...a) => addRosterEntry(...a),
  updateRosterEntry: vi.fn(() => Promise.resolve()),
  removeRosterEntry: vi.fn(() => Promise.resolve()),
}))
const recordsMissingLearner = vi.fn()
vi.mock('../../../utils/classRecords', () => ({ recordsMissingLearner: (...a) => recordsMissingLearner(...a) }))
vi.mock('../../register', async () => ({
  newLearnerScope: (await vi.importActual('../../register/lib/registerPeriod')).newLearnerScope,
  NewLearnerSyncModal: ({ learner }) => <div role="dialog" aria-label="sync records">{learner.fullName}</div>,
}))

const REGISTER = { id: 'c1', className: 'Grade 3', grade: '3', year: 2027, term: 'Term 1' }

async function openAdd(user, register = REGISTER) {
  render(
    <MemoryRouter>
      <ClassListWorkspace register={register} onCapture={() => {}} onImportFile={() => {}} onPasteNames={() => {}} />
    </MemoryRouter>,
  )
  await user.click(screen.getAllByRole('button', { name: 'Add learner' })[0])
  return screen.getByRole('dialog', { name: 'Add a learner' })
}

describe('ClassListWorkspace — Save and add another', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    addRosterEntry.mockResolvedValue('new-1')
    recordsMissingLearner.mockResolvedValue([])
  })

  it('saves the learner and keeps the pop-up open for the next one', async () => {
    const user = userEvent.setup()
    await openAdd(user)
    await user.type(screen.getByLabelText(/Full name/), 'Chanda Mulenga')
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Chanda Mulenga added.'))
    expect(addRosterEntry).toHaveBeenCalledWith('c1', 'teacher-1', expect.objectContaining({ fullName: 'Chanda Mulenga' }))
    expect(screen.getByRole('dialog', { name: 'Add a learner' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Full name/)).toHaveValue('')

    await user.type(screen.getByLabelText(/Full name/), 'Lubona Mwale')
    await user.click(within(screen.getByRole('dialog', { name: 'Add a learner' })).getByRole('button', { name: 'Add learner' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add a learner' })).toBeNull())
    expect(addRosterEntry).toHaveBeenCalledTimes(2)
  })

  it('offers the first day of term from the school calendar', async () => {
    const user = userEvent.setup()
    await openAdd(user)
    expect(screen.getByRole('button', { name: /First day of term/ })).toBeInTheDocument()
  })

  it('closes for the records question when the class already has marks this term', async () => {
    const user = userEvent.setup()
    recordsMissingLearner.mockResolvedValue([{ id: 'r1' }])
    await openAdd(user)
    await user.type(screen.getByLabelText(/Full name/), 'Chanda Mulenga')
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))

    await waitFor(() => expect(screen.getByRole('dialog', { name: 'sync records' })).toHaveTextContent('Chanda Mulenga'))
    expect(screen.queryByRole('dialog', { name: 'Add a learner' })).toBeNull()
  })

  it('looks in the school term when the class has no term saved', async () => {
    const user = userEvent.setup()
    await openAdd(user, { ...REGISTER, term: '' })
    await user.type(screen.getByLabelText(/Full name/), 'Chanda Mulenga')
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))
    await waitFor(() => expect(recordsMissingLearner).toHaveBeenCalledWith('c1', 'new-1', {
      term: expect.stringMatching(/^Term [123]$/), year: 2027, includeNoTerm: true,
    }))
  })

  it('keeps the pop-up and what was typed when the save fails', async () => {
    const user = userEvent.setup()
    addRosterEntry.mockRejectedValue(new Error('offline'))
    await openAdd(user)
    await user.type(screen.getByLabelText(/Full name/), 'Chanda Mulenga')
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Could not save: offline'))
    expect(screen.getByRole('dialog', { name: 'Add a learner' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Full name/)).toHaveValue('Chanda Mulenga')
  })
})
