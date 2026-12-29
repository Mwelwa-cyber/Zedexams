/**
 * /admin/question-review: the badge counts the whole queue (it used to show
 * the page size, 200), the rest can be loaded, and questions with no topic
 * are marked and can be picked out.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
const mockControl = vi.hoisted(() => ({ value: {} }))
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(), setDoc: vi.fn(), serverTimestamp: vi.fn(),
  onSnapshot: (_ref, next) => { next({ exists: () => true, data: () => mockControl.value }); return () => {} },
}))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../utils/questionBankService', () => ({ parseBankQuestion: (row) => row.question || null }))

const mockLoad = vi.fn()
const mockCount = vi.fn()
const mockEdit = vi.fn(async () => {})
const mockApprove = vi.fn(async () => {})
const mockMerge = vi.fn(async () => {})
const mockClear = vi.fn()
const mockAside = vi.fn()
const mockOriginal = vi.fn(async () => null)
vi.mock('../lib/adminQuestionBankService', () => ({
  QUEUE_LIMIT: 2,
  loadReviewQueue: (...a) => mockLoad(...a),
  countReviewQueue: (...a) => mockCount(...a),
  approveQuestion: (...a) => mockApprove(...a), editAndApproveQuestion: (...a) => mockEdit(...a), rejectQuestion: vi.fn(),
  archiveQuestion: vi.fn(), keepPrivateQuestion: vi.fn(), mergeWithExisting: (...a) => mockMerge(...a),
  clearReviewQueue: (...a) => mockClear(...a),
  loadSetAside: (...a) => mockAside(...a),
  loadBankQuestion: (...a) => mockOriginal(...a),
}))

import QuestionReviewQueue from './QuestionReviewQueue'

const renderPage = () => render(<MemoryRouter><ToastProvider><QuestionReviewQueue /></ToastProvider></MemoryRouter>)
const page = rows => { mockLoad.mockReset(); mockLoad.mockResolvedValueOnce({ rows, error: null, cursor: 'z', done: true }) }

const q1 = { id: 'a', preview: 'Pattern question', grade: '7', subject: 'special-paper-1', reviewStatus: 'needs_admin', aiReview: { recommendation: 'approve' } }
const q2 = { id: 'b', preview: 'Crop question', grade: '7', subject: 'special-paper-1', topic: 'Farming', reviewStatus: 'needs_admin' }
const q3 = { id: 'c', preview: 'Uniform question', reviewStatus: 'duplicate', duplicateOf: 'x', topic: 'Logic' }

beforeEach(() => {
  mockControl.value = {}
  mockLoad.mockReset()
  mockCount.mockResolvedValue(3)
  mockLoad
    .mockResolvedValueOnce({ rows: [q1, q2], error: null, cursor: 'b', done: false })
    .mockResolvedValueOnce({ rows: [q3], error: null, cursor: 'c', done: true })
})

describe('QuestionReviewQueue', () => {
  it('counts the whole queue, not the page', async () => {
    renderPage()
    expect(await screen.findByText('3 to review')).toBeInTheDocument()
    expect(screen.getByText(/Loaded 2 of 3 questions/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Load 2 more/ }))
    expect(await screen.findByText('Uniform question')).toBeInTheDocument()
    expect(mockLoad).toHaveBeenLastCalledWith({ cursor: 'b' })
  })

  it('marks and filters questions with no topic', async () => {
    renderPage()
    const card = (await screen.findByText('Pattern question')).closest('.rounded-2xl')
    expect(within(card).getByText('No topic')).toBeInTheDocument()
    expect(within(card).getByText('Special Paper 1')).toBeInTheDocument()
    expect(within(card).getByText('Grade 7')).toBeInTheDocument()
    expect(within(card).getByText('The checker suggests approving')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^No topic \(1\)/ }))
    expect(screen.getByText('Pattern question')).toBeInTheDocument()
    expect(screen.queryByText('Crop question')).not.toBeInTheDocument()
  })

  it('loads the next page once every loaded question is dealt with', async () => {
    mockLoad.mockReset()
    mockLoad
      .mockResolvedValueOnce({ rows: [q1], error: null, cursor: 'a', done: false })
      .mockResolvedValueOnce({ rows: [q3], error: null, cursor: 'c', done: true })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    expect(await screen.findByText('Uniform question')).toBeInTheDocument()
    expect(screen.queryByText('All caught up!')).not.toBeInTheDocument()
  })

  it('never calls a failed read "all caught up"', async () => {
    mockLoad.mockReset()
    mockLoad
      .mockResolvedValueOnce({ rows: [], error: 'offline', cursor: null, done: true })
      .mockResolvedValueOnce({ rows: [q1], error: null, cursor: 'a', done: true })
    renderPage()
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
      rows: [{ ...q1, question: { type: 'short_answer', text: stem, explanation: 'Half.' } }], error: null, cursor: 'a', done: true,
    })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'More' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit and approve' }))
    expect(screen.getByLabelText('Question')).toHaveAttribute('readonly')
    await userEvent.type(screen.getByLabelText(/Marking guide/), ' Yes.')
    await userEvent.click(screen.getByRole('button', { name: /Save & approve/ }))
    expect(mockEdit).toHaveBeenCalledWith('a', { marks: 1, explanation: 'Half. Yes.' }, 'admin1')
  })

  const mcq = { type: 'mcq', text: 'Which is a noun?', options: ['run', 'table', 'quickly', 'blue'], correctAnswer: 1 }

  it('shows every choice, with the right one marked', async () => {
    page([{ ...q1, question: mcq }])
    renderPage()
    await waitFor(() => expect(screen.getAllByRole('listitem').map(li => li.textContent))
      .toEqual(['A.run', 'B.table✓ Right answer', 'C.quickly', 'D.blue']))
  })

  it('never shows an answer nobody chose, and cannot approve it', async () => {
    page([{ ...q1, question: { ...mcq, correctAnswer: 0, answerKnown: false } }])
    renderPage()
    expect(await screen.findByText('No answer chosen')).toBeInTheDocument()
    expect(screen.queryByText(/Right answer/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
  })

  it('shows the question a duplicate repeats and merges with one tap', async () => {
    mockOriginal.mockResolvedValueOnce({ id: 'x', preview: 'Uniform question (first)' })
    page([q3])
    renderPage()
    expect(await screen.findByText('Uniform question (first)')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Same question, merge' }))
    expect(mockMerge).toHaveBeenCalledWith('c', 'x', 'admin1')
  })

  it('approves all the checker suggests, after asking, and leaves out one with no answer', async () => {
    mockApprove.mockClear()
    const row = (id, question) => ({ ...q1, id, preview: `Q ${id}`, question })
    page([row('1', mcq), row('2', mcq), row('3', { ...mcq, answerKnown: false }), q2])
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /^Checker says approve \(3\)/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Approve all 2' }))
    expect(mockApprove).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Approve 2' }))
    expect(await screen.findByText('2 questions approved.')).toBeInTheDocument()
    expect(mockApprove.mock.calls.map(c => c[0])).toEqual(['1', '2'])
  })

  it('files a question under the suggested topic only when asked', async () => {
    mockApprove.mockClear()
    page([{ ...q1, aiReview: { recommendation: 'approve', suggestedTopic: 'Nutrition', scores: { answerCorrectness: 30, accuracy: 90 } } }])
    renderPage()
    expect(await screen.findByText(/Check the marked answer/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Approve under this topic' }))
    expect(mockApprove).toHaveBeenCalledWith('a', 'admin1', 'Nutrition')
  })

  it('clears the waiting list only after asking, and says what is left', async () => {
    mockClear.mockResolvedValueOnce({ looked: 3, approved: 1, merged: 1, kept: 1, stopped: false })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Clear the waiting list' }))
    expect(mockClear).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Clear the list' }))
    expect(await screen.findByText(/1 approved, 1 copies put away\. 1 left for you/)).toBeInTheDocument()
    expect(mockClear.mock.calls[0][0].adminUid).toBe('admin1')
  })

  it('says what the checker did by itself, and offers the button only when it is not working', async () => {
    const at = { toMillis: () => Date.now() - 60e3, toDate: () => new Date() }
    mockControl.value = { autoApprove: true, sweep: { lastRunAt: at, today: { approved: 1200, merged: 30, aside: 4 }, held: 'day' } }
    const { unmount } = renderPage()
    expect(await screen.findByText(/1,200 approved, 30 copies put away, 4 not shared/)).toBeInTheDocument()
    expect(screen.getByText(/carries on with the rest tomorrow/)).toBeInTheDocument()
    expect(await screen.findByText('3 to review')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear the waiting list' })).not.toBeInTheDocument()
    unmount()
    page([q1])
    mockControl.value = { ...mockControl.value, paused: true }
    renderPage()
    expect(await screen.findByRole('button', { name: 'Clear the waiting list' })).toBeInTheDocument()
    expect(screen.getByText(/The checker is paused/)).toBeInTheDocument()
  })

  it('lists what was not shared, with the reason, and can share one after all', async () => {
    mockApprove.mockClear()
    mockAside.mockResolvedValueOnce({ rows: [{ id: 'k', preview: 'Kept question', reviewStatus: 'private_saved', question: mcq, autoReview: { reason: 'Its picture is no longer there.' } }], cursor: 'k', done: true })
    page([])
    mockCount.mockResolvedValue(0)
    renderPage()
    const summary = await screen.findByText('Questions the checker did not share')
    expect(mockAside).not.toHaveBeenCalled()
    await userEvent.click(summary)
    expect(await screen.findByText('Its picture is no longer there.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(mockApprove).toHaveBeenCalledWith('k', 'admin1')
    await waitFor(() => expect(screen.queryByText('Its picture is no longer there.')).not.toBeInTheDocument())
  })
})
