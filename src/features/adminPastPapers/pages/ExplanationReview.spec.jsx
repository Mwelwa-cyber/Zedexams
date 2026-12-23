/** /admin/papers/:paperId/explanations — failures are shown, and a refresh keeps an open edit. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const service = vi.hoisted(() => ({
  loadExplanationQueue: vi.fn(), reviewExplanation: vi.fn(), draftExplanations: vi.fn(), bulkApprove: vi.fn(),
}))
vi.mock('../services/explanationService', () => service)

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
const open = () => render(<MemoryRouter><ExplanationReview /></MemoryRouter>)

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
})
