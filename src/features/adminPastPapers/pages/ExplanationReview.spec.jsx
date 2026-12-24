/** /admin/papers/:paperId/explanations — failures are shown, and a refresh keeps an open edit. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const service = vi.hoisted(() => ({
  loadExplanationQueue: vi.fn(), reviewExplanation: vi.fn(), draftExplanations: vi.fn(), bulkApprove: vi.fn(),
}))
vi.mock('../services/explanationService', () => service)

import { ToastProvider } from '../../../shared/components/Toast'
import ExplanationReview from './ExplanationReview'

const row = (id) => ({
  id, n: null, order: id === 'a' ? 0 : 1, stem: `Stem ${id}`, options: ['x', 'y'], correctIndex: 0,
  explanationStatus: 'ai_draft', why: `Why ${id}`, distractors: { B: 'no' }, example: '',
})
const queue = () => ({
  ok: true,
  data: { quizId: 'q', coverage: { coverage: 0, approved: 0, drafted: 2, missing: 0 }, questions: [row('a'), row('b')] },
})

beforeEach(() => {
  vi.clearAllMocks()
  service.loadExplanationQueue.mockImplementation(async () => queue())
})
const open = () => render(<MemoryRouter><ToastProvider><ExplanationReview /></ToastProvider></MemoryRouter>)

describe('ExplanationReview', () => {
  it('shows why a save failed, in the row', async () => {
    service.reviewExplanation.mockResolvedValue({ ok: false, message: 'Too long.' })
    open()
    await userEvent.click((await screen.findAllByRole('button', { name: 'Approve' }))[0])
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. Too long.')
  })

  it('keeps another row open, with its text, while the list refreshes', async () => {
    service.reviewExplanation.mockResolvedValue({ ok: true, data: {} })
    open()
    await userEvent.click((await screen.findAllByRole('button', { name: 'Edit' }))[1])
    const box = screen.getByLabelText('Why A is right')
    await userEvent.clear(box)
    await userEvent.type(box, 'My words')
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(service.loadExplanationQueue).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('Why A is right')).toHaveValue('My words')
  })

  it('shows every option under the question, with the right one marked', async () => {
    open()
    await screen.findByText('Stem a')
    expect(screen.getAllByText(/^A\. x/)[0]).toHaveTextContent('right answer')
    expect(screen.getAllByText(/^B\. y/)[0]).not.toHaveTextContent('right answer')
  })

  it('asks before approving all, and approves the ones it named', async () => {
    service.bulkApprove.mockResolvedValue({ ok: true, data: { approved: 2, skipped: 0 } })
    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Approve all 2' }))
    expect(service.bulkApprove).not.toHaveBeenCalled()
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('Learners will see these explanations')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve all 2' }))
    expect(service.bulkApprove).toHaveBeenCalledWith({ quizId: 'q', questionIds: ['a', 'b'] })
    expect(await screen.findByText('2 approved. Learners can see them now.')).toBeInTheDocument()
  })

  it('asks before a reject deletes the words', async () => {
    service.reviewExplanation.mockResolvedValue({ ok: true, data: {} })
    open()
    await userEvent.click((await screen.findAllByRole('button', { name: 'Reject' }))[0])
    expect(service.reviewExplanation).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Reject it' }))
    await waitFor(() => expect(service.reviewExplanation).toHaveBeenCalledWith(expect.objectContaining({ questionId: 'a', action: 'reject' })))
  })

  it('keeps an unfinished edit on screen when another filter is picked', async () => {
    open()
    await userEvent.click((await screen.findAllByRole('button', { name: 'Edit' }))[0])
    await userEvent.type(screen.getByLabelText('Why A is right'), ' more')
    await userEvent.click(screen.getByRole('button', { name: 'Approved' }))
    expect(screen.getByLabelText('Why A is right')).toHaveValue('Why a more')
    expect(screen.queryByText('Stem b')).not.toBeInTheDocument()
  })

  it('offers Try again when the list could not be loaded', async () => {
    service.loadExplanationQueue.mockResolvedValueOnce({ ok: false, message: 'Check your connection and try again.' })
    open()
    await userEvent.click(await screen.findByRole('button', { name: /Try again/ }))
    expect(await screen.findByText('Stem a')).toBeInTheDocument()
  })
})
