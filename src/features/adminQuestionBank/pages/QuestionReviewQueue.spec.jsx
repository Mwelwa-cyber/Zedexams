/**
 * /admin/question-review: the badge counts the whole queue (it used to show
 * the page size, 200), the rest can be loaded, and questions with no topic
 * are marked and can be picked out.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(), setDoc: vi.fn(), serverTimestamp: vi.fn(),
  onSnapshot: (_ref, next) => { next({ exists: () => false, data: () => ({}) }); return () => {} },
}))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../utils/questionBankService', () => ({ parseBankQuestion: (row) => row.question || null }))

const mockLoad = vi.fn()
const mockCount = vi.fn()
const mockEdit = vi.fn(async () => {})
const mockApprove = vi.fn(async () => {})
vi.mock('../lib/adminQuestionBankService', () => ({
  QUEUE_LIMIT: 2,
  loadReviewQueue: (...a) => mockLoad(...a),
  countReviewQueue: (...a) => mockCount(...a),
  approveQuestion: (...a) => mockApprove(...a), editAndApproveQuestion: (...a) => mockEdit(...a), rejectQuestion: vi.fn(),
  archiveQuestion: vi.fn(), keepPrivateQuestion: vi.fn(), mergeWithExisting: vi.fn(),
}))

import QuestionReviewQueue from './QuestionReviewQueue'

const q1 = { id: 'a', preview: 'Pattern question', grade: '7', subject: 'special-paper-1', reviewStatus: 'needs_admin', aiReview: { recommendation: 'approve' } }
const q2 = { id: 'b', preview: 'Crop question', grade: '7', subject: 'special-paper-1', topic: 'Farming', reviewStatus: 'needs_admin' }
const q3 = { id: 'c', preview: 'Uniform question', reviewStatus: 'duplicate', duplicateOf: 'x', topic: 'Logic' }

beforeEach(() => {
  mockLoad.mockReset()
  mockCount.mockResolvedValue(3)
  mockLoad
    .mockResolvedValueOnce({ rows: [q1, q2], error: null, cursor: 'b', done: false })
    .mockResolvedValueOnce({ rows: [q3], error: null, cursor: 'c', done: true })
})

describe('QuestionReviewQueue', () => {
  it('counts the whole queue, not the page', async () => {
    render(<QuestionReviewQueue />)
    expect(await screen.findByText('3 to review')).toBeInTheDocument()
    expect(screen.getByText(/Loaded 2 of 3 questions/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Load 2 more/ }))
    expect(await screen.findByText('Uniform question')).toBeInTheDocument()
    expect(mockLoad).toHaveBeenLastCalledWith({ cursor: 'b' })
  })

  it('marks and filters questions with no topic', async () => {
    render(<QuestionReviewQueue />)
    const card = (await screen.findByText('Pattern question')).closest('.rounded-2xl')
    expect(within(card).getByText('No topic')).toBeInTheDocument()
    expect(within(card).getByText('Special Paper 1')).toBeInTheDocument()
    expect(within(card).getByText('Grade 7')).toBeInTheDocument()
    expect(within(card).getByText('Qix suggests approving')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^No topic \(1\)/ }))
    expect(screen.getByText('Pattern question')).toBeInTheDocument()
    expect(screen.queryByText('Crop question')).not.toBeInTheDocument()
  })

  it('loads the next page once every loaded question is dealt with', async () => {
    mockLoad.mockReset()
    mockLoad
      .mockResolvedValueOnce({ rows: [q1], error: null, cursor: 'a', done: false })
      .mockResolvedValueOnce({ rows: [q3], error: null, cursor: 'c', done: true })
    render(<QuestionReviewQueue />)
    await userEvent.click(await screen.findByRole('button', { name: '✅ Approve' }))
    expect(await screen.findByText('Uniform question')).toBeInTheDocument()
    expect(screen.queryByText('All caught up!')).not.toBeInTheDocument()
  })

  it('never calls a failed read "all caught up"', async () => {
    mockLoad.mockReset()
    mockLoad
      .mockResolvedValueOnce({ rows: [], error: 'offline', cursor: null, done: true })
      .mockResolvedValueOnce({ rows: [q1], error: null, cursor: 'a', done: true })
    render(<QuestionReviewQueue />)
    expect(await screen.findByRole('alert')).toHaveTextContent('offline')
    expect(screen.queryByText('All caught up!')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Pattern question')).toBeInTheDocument()
  })

  it('sends only what was changed, and locks a field with maths in it', async () => {
    const stem = JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [
      { type: 'text', text: 'Work out ' }, { type: 'mathFraction', attrs: { num: '1', den: '2' } },
    ] }] })
    mockLoad.mockReset()
    mockLoad.mockResolvedValueOnce({
      rows: [{ ...q1, question: { text: stem, explanation: 'Half.' } }], error: null, cursor: 'a', done: true,
    })
    render(<QuestionReviewQueue />)
    await userEvent.click(await screen.findByRole('button', { name: /Edit & approve/ }))
    expect(screen.getByLabelText('Question')).toHaveAttribute('readonly')
    await userEvent.type(screen.getByLabelText(/Marking guide/), ' Yes.')
    await userEvent.click(screen.getByRole('button', { name: /Save & approve/ }))
    expect(mockEdit).toHaveBeenCalledWith('a', { marks: 1, explanation: 'Half. Yes.' }, 'admin1')
  })
})
