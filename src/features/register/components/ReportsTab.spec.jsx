/** What each record says under its name on the Reports tab. */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ userProfile: null, isAdmin: false }) }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ error: vi.fn() }) }))
vi.mock('../../../utils/classRecords', () => ({
  listRecords: vi.fn(async () => [{
    id: 'r1', title: 'Mid-term Test', type: 'mark_schedule', term: 'Term 1', year: 2026,
    columns: [{ key: 't', label: 'Test', max: 50 }],
    rosterSnapshot: [{ rosterId: 'a', fullName: 'Mary' }, { rosterId: 'b', fullName: 'John' }],
    marks: { a: { t: 40 } },
    stats: { count: 2, classAverage: 40 },
  }]),
}))

import ReportsTab from './ReportsTab'

describe('ReportsTab', () => {
  it('works the average out again, without the learner who was absent', async () => {
    render(<ReportsTab register={{ id: 'c1', term: 'Term 1', year: 2026 }} />)
    expect(await screen.findByText(/Mark schedule · 1 of 2 have marks · avg 80%/)).toBeInTheDocument()
  })
})
