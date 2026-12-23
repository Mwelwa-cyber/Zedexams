/** The Type box must show what a linked paper really is, and save the same. */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const createRecordFromRoster = vi.fn(async () => 'rec-1')
vi.mock('../../../utils/classRecords', () => ({
  createRecordFromRoster: (...args) => createRecordFromRoster(...args),
}))
vi.mock('../../../contexts/AuthContext', () => {
  const currentUser = { uid: 't1' }
  return { useAuth: () => ({ currentUser }) }
})
vi.mock('../../../hooks/useFirestore', () => {
  const store = {
    getMyAssessments: async () => [
      { id: 'p1', title: 'Term 2 paper', assessmentType: 'mid_term', totalMarks: 50 },
      { id: 'p2', title: 'Old paper', assessmentType: 'exam', totalMarks: 60 },
    ],
    getAssessmentQuestions: async () => [],
  }
  return { useFirestore: () => store }
})
vi.mock('../../../shared/components/Toast', () => {
  const toast = { success: vi.fn(), error: vi.fn() }
  return { useToast: () => toast }
})
// The list of saved records is not under test: draw only the create form.
vi.mock('./ClassRecordsPanel', () => ({
  default: ({ register, renderCreate }) => renderCreate({ register, roster: [{ id: 'a', fullName: 'Mary Banda', status: 'active' }], onCreated: () => {}, onCancel: () => {} }),
}))

import AssessmentResultsTab from './AssessmentResultsTab'

const register = { id: 'c1', term: 'Term 2', year: 2026 }

describe('AssessmentResultsTab type', () => {
  it('shows the linked paper as its own type, old names included', async () => {
    render(<AssessmentResultsTab register={register} />)
    const type = screen.getByLabelText('Type')
    await userEvent.selectOptions(await screen.findByLabelText(/Link an assessment/), 'p1')
    expect(type).toHaveDisplayValue('Mid-Term Test')
    await userEvent.selectOptions(screen.getByLabelText(/Link an assessment/), 'p2')
    expect(type).toHaveDisplayValue('Examination')
    await userEvent.click(screen.getByRole('button', { name: /^Create/ }))
    expect(createRecordFromRoster).toHaveBeenCalledWith(expect.objectContaining({ assessmentType: 'examination' }))
  })
})
