/** The list of marking records: true figures, room for the title, Delete out of the way. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const store = vi.hoisted(() => ({ records: [] }))
const deleteRecord = vi.fn(async () => {})
vi.mock('../../../utils/classRoster', () => ({ listRoster: async () => [] }))
vi.mock('../../../utils/classRecords', () => ({
  listRecords: async () => store.records,
  getRecord: async (_classId, id) => store.records.find((r) => r.id === id),
  deleteRecord: (...args) => deleteRecord(...args),
}))
vi.mock('../../../contexts/AuthContext', () => {
  const currentUser = { uid: 't1' }
  return { useAuth: () => ({ currentUser, userProfile: {} }) }
})
vi.mock('../../../shared/components/Toast', () => {
  const toast = { success: vi.fn(), error: vi.fn() }
  return { useToast: () => toast }
})

import ClassRecordsPanel from './ClassRecordsPanel'
import { RegisterUnsavedGuardProvider, useRegisterUnsavedGuard } from './registerUnsavedGuard'
import { handleBackPress } from '../../../shared/utils/backHandlerCore'

const LONG = 'End of Term Three Creative and Technology Studies Examination'
const rec = (over = {}) => ({
  id: 'r1', type: 'assessment', title: LONG, term: 'Term 3', year: 2026,
  columns: [{ key: 's', label: 'Score', max: 50 }],
  rosterSnapshot: [{ rosterId: 'a', fullName: 'Mary Banda' }, { rosterId: 'b', fullName: 'John Phiri' }],
  marks: { a: { s: 40 } },
  // Stored before learners with no marks were left out.
  stats: { count: 2, classAverage: 40, passRate: 50 },
  ...over,
})
const show = (type = 'assessment') => render(
  <ClassRecordsPanel register={{ id: 'c1', term: 'Term 3', year: 2026 }} type={type} renderCreate={() => null} />,
)

describe('ClassRecordsPanel', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); store.records = [rec()] })

  it('works the figures out from the marks, not from old stored ones', async () => {
    show()
    expect(await screen.findByText('1 of 2 learners have marks · 1 column · avg 80% · pass 100%')).toBeInTheDocument()
  })

  it('says not marked yet when nobody has a mark', async () => {
    store.records = [rec({ marks: {}, stats: { count: 2, classAverage: 0, passRate: 0 } })]
    show()
    expect(await screen.findByText('2 learners · 1 column · not marked yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Analysis' })).not.toBeInTheDocument()
  })

  it('shows the whole title and keeps Delete in the menu, with its draft', async () => {
    localStorage.setItem('zedexams:mark-draft:t1:c1:r1', '{}')
    show()
    expect(await screen.findByText(LONG)).not.toHaveClass('truncate')
    expect(screen.queryByText('Delete')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: `More for ${LONG}` }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(deleteRecord).toHaveBeenCalledWith('c1', 'r1')
    expect(localStorage.getItem('zedexams:mark-draft:t1:c1:r1')).toBeNull()
  })

  it('Back closes the analysis, then the mark list, and asks about marks not saved', async () => {
    const ask = vi.fn(() => false)
    function Page() {
      const guard = useRegisterUnsavedGuard(ask)
      return (
        <RegisterUnsavedGuardProvider value={guard.contextValue}>
          <ClassRecordsPanel register={{ id: 'c1', term: 'Term 3', year: 2026 }} type="assessment" renderCreate={() => null} />
        </RegisterUnsavedGuardProvider>
      )
    }
    const back = () => { let took; act(() => { took = handleBackPress() }); return took }
    render(<Page />)
    await userEvent.click(await screen.findByRole('button', { name: 'Analysis' }))
    expect(back()).toBe(true)
    await userEvent.click(await screen.findByRole('button', { name: 'Enter marks' }))
    const box = await screen.findByLabelText('Score mark for Mary Banda')
    fireEvent.change(box, { target: { value: '41' } })
    expect(back()).toBe(true)
    expect(ask).toHaveBeenCalled()
    expect(box).toBeInTheDocument()
    ask.mockReturnValue(true)
    expect(back()).toBe(true)
    expect(await screen.findByRole('button', { name: 'Enter marks' })).toBeInTheDocument()
    expect(back()).toBe(false)
  })

  it.each([['assessment', 'Back to assessment results'], ['sba', 'Back to SBA'], ['mark_schedule', 'Back to mark schedules']])(
    'a %s goes %s', async (type, label) => {
      store.records = [rec({ type })]
      show(type)
      await userEvent.click(await screen.findByRole('button', { name: 'Enter marks' }))
      expect(await screen.findByRole('button', { name: new RegExp(label) })).toBeInTheDocument()
    },
  )
})
