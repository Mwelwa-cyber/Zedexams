/** The New mark schedule form: the term it is filed under, and a second one with the same name. */
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const createRecordFromRoster = vi.fn(async () => 'rec-1')
vi.mock('../../../utils/classRecords', () => ({ createRecordFromRoster: (...args) => createRecordFromRoster(...args) }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 't1' } }) }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
const onCreated = vi.fn()
vi.mock('./ClassRecordsPanel', () => ({
  default: ({ register, renderCreate }) => renderCreate({
    register,
    roster: [{ id: 'a', fullName: 'Mary Banda', status: 'active' }],
    records: [{ id: 'old', title: 'Mid-term Test', term: 'Term 2', year: 2026 }],
    onCreated: (...args) => onCreated(...args),
    onCancel: () => {},
  }),
}))

import MarkSchedulesTab from './MarkSchedulesTab'

describe('MarkSchedulesTab form', () => {
  beforeEach(() => vi.clearAllMocks())

  it('files a class with no term under the school calendar’s', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-05T08:00:00Z'), toFake: ['Date'] })
    render(<MarkSchedulesTab register={{ id: 'c1', term: '', year: 2026 }} />)
    await userEvent.type(screen.getByPlaceholderText(/^Title/), 'Mid-term Test')
    await userEvent.click(screen.getByRole('button', { name: /^Create/ }))
    expect(createRecordFromRoster).toHaveBeenCalledWith(expect.objectContaining({ term: 'Term 3', year: 2026 }))
    vi.useRealTimers()
  })

  it('asks before a second schedule with the same name in the same term', async () => {
    render(<MarkSchedulesTab register={{ id: 'c1', term: 'Term 2', year: 2026 }} />)
    await userEvent.type(screen.getByPlaceholderText(/^Title/), 'mid-term test')
    await userEvent.click(screen.getByRole('button', { name: /^Create/ }))
    expect(createRecordFromRoster).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Open that one' }))
    expect(onCreated).toHaveBeenCalledWith('old')
    await userEvent.click(screen.getByRole('button', { name: 'Make another' }))
    expect(createRecordFromRoster).toHaveBeenCalledTimes(1)
  })
})
