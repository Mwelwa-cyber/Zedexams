import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import SbaTab from './SbaTab'

const createRecordFromRoster = vi.fn(async () => 'new-id')

// ClassRecordsPanel owns listing/Firestore; here we only need its create form.
vi.mock('./ClassRecordsPanel', () => ({
  default: ({ renderCreate, renderSummary, register }) => (<>
    {renderSummary && renderSummary(globalThis.__sbaRecords || [])}
    {renderCreate({
    register,
    records: globalThis.__sbaRecords || [],
    roster: [{ id: 'r1', status: 'active', fullName: 'Mary Banda' }],
    onCreated: () => {},
    onCancel: () => {},
    })}
  </>),
}))
vi.mock('../../../utils/classRecords', () => ({
  createRecordFromRoster: (...a) => createRecordFromRoster(...a),
  listRecords: vi.fn(async () => []),
}))
vi.mock('../../../utils/classRegister', () => ({ listTeacherRegisters: vi.fn(async () => []) }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 't1' } }) }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

function renderTab(grade, url = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <SbaTab register={{ id: 'reg1', grade, year: 2026 }} />
    </MemoryRouter>,
  )
}

describe('SbaTab curriculum', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); globalThis.__sbaRecords = [] })

  it('Grade 4 uses the new curriculum and offers no switch', () => {
    renderTab('4')
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(screen.getByText(/uses the new curriculum SBA/i)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Technology Studies' })).toBeInTheDocument()
  })

  it('Grade 7 uses the old curriculum and offers no switch', () => {
    renderTab('7')
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(screen.getByText(/uses the old curriculum SBA/i)).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Technology Studies' })).not.toBeInTheDocument()
  })

  it('Grade 5 lets the teacher switch and the subjects follow', () => {
    renderTab('5', '/?curriculum=cbc')
    expect(screen.getByRole('radiogroup')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Technology Studies' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /old curriculum/i }))
    expect(screen.queryByRole('option', { name: 'Technology Studies' })).not.toBeInTheDocument()
  })

  it('saves new-curriculum records tagged cbc, old ones tagged obc', async () => {
    renderTab('5', '/?curriculum=cbc')
    fireEvent.click(screen.getByRole('button', { name: /Create & enter marks/i }))
    await waitFor(() => expect(createRecordFromRoster).toHaveBeenCalledTimes(1))
    expect(createRecordFromRoster.mock.calls[0][0].curriculum).toBe('cbc')
    expect(createRecordFromRoster.mock.calls[0][0].title).toMatch(/new curriculum/i)

    createRecordFromRoster.mockClear()
    fireEvent.click(screen.getByRole('radio', { name: /old curriculum/i }))
    fireEvent.click(screen.getByRole('button', { name: /Create & enter marks/i }))
    await waitFor(() => expect(createRecordFromRoster).toHaveBeenCalledTimes(1))
    expect(createRecordFromRoster.mock.calls[0][0].curriculum).toBe('obc')
  })

  it('stamps a new year record with the grade it was made for', async () => {
    renderTab('5', '/?curriculum=cbc')
    fireEvent.click(screen.getByRole('button', { name: /Create & enter marks/i }))
    await waitFor(() => expect(createRecordFromRoster).toHaveBeenCalledTimes(1))
    expect(createRecordFromRoster.mock.calls[0][0].grade).toBe(5)
  })

  it('starts on the first subject without a record and flags duplicates', () => {
    globalThis.__sbaRecords = [{ type: 'sba', subject: 'english', curriculum: 'cbc' }]
    renderTab('4')
    expect(screen.getByRole('option', { name: /English.*✓ done/ })).toBeInTheDocument()
    expect(screen.getByRole('combobox')).toHaveValue('zambian_language')
    expect(screen.queryByText(/already has a record/i)).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'english' } })
    expect(screen.getByText(/already has a record/i)).toBeInTheDocument()
  })

  it('shows what is still to do across the class', () => {
    globalThis.__sbaRecords = [{
      type: 'sba', subject: 'english', curriculum: 'cbc',
      rosterSnapshot: [{ rosterId: 'a' }], marks: { a: { t: 5 } },
    }]
    renderTab('4')
    expect(screen.getByText(/1 of 8 subjects fully marked/i)).toBeInTheDocument()
    expect(screen.getByText(/Still to do:.*Mathematics/i)).toBeInTheDocument()
  })

  it('warns before building a Final when learners have no Grade 4 mark', async () => {
    renderTab('5', '/?curriculum=cbc')
    fireEvent.click(screen.getByRole('button', { name: /Final SBA/i }))
    fireEvent.click(screen.getByRole('button', { name: /Create & enter marks/i }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/Grade 4/)
    expect(alert).toHaveTextContent(/Mary Banda/)
    expect(createRecordFromRoster).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Create anyway/i }))
    await waitFor(() => expect(createRecordFromRoster).toHaveBeenCalledTimes(1))
  })
})
