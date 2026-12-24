/** The New assessment result form: type, papers to link, term, and a second result with the same name. */
import { beforeEach, describe, it, expect, vi } from 'vitest'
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
      { id: 'p1', title: 'Term 2 paper', assessmentType: 'mid_term', totalMarks: 50, grade: '7' },
      { id: 'p2', title: 'Old paper', assessmentType: 'exam', totalMarks: 60, grade: 'G5', subject: 'english' },
      { id: 'p3', title: 'Science paper', assessmentType: 'exam', totalMarks: 60, grade: '5', subject: 'science' },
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

describe('AssessmentResultsTab form', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists the papers of this class’s grade first, its subject at the top', async () => {
    render(<AssessmentResultsTab register={{ ...register, grade: '5', subject: 'Science' }} />)
    const mine = await screen.findByRole('group', { name: 'Grade 5 papers' })
    expect([...mine.children].map((o) => o.value)).toEqual(['p3', 'p2'])
    expect([...screen.getByRole('group', { name: 'Other grades' }).children].map((o) => o.value)).toEqual(['p1'])
  })

  it('starts on the class’s term, else on the calendar’s', () => {
    const { unmount } = render(<AssessmentResultsTab register={register} />)
    expect(screen.getByLabelText('Term')).toHaveValue('Term 2')
    unmount()
    vi.useFakeTimers({ now: new Date('2026-10-05T08:00:00Z'), toFake: ['Date'] })
    render(<AssessmentResultsTab register={{ ...register, term: '' }} />)
    expect(screen.getByLabelText('Term')).toHaveValue('Term 3')
    vi.useRealTimers()
  })

  it('asks before a second result with the same name in the same term', async () => {
    render(<AssessmentResultsTab register={register} />)
    await userEvent.type(screen.getByPlaceholderText(/^Title/), 'mid-term test ')
    await userEvent.click(screen.getByRole('button', { name: /^Create/ }))
    expect(createRecordFromRoster).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('This class already has “Mid-term Test” for Term 2.')
    await userEvent.click(screen.getByRole('button', { name: 'Open that one' }))
    expect(onCreated).toHaveBeenCalledWith('old')
    await userEvent.click(screen.getByRole('button', { name: 'Make another' }))
    expect(createRecordFromRoster).toHaveBeenCalledTimes(1)
  })
})
