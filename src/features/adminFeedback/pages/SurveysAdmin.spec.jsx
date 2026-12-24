/**
 * SurveysAdmin — the Preview button. Admins never get the real survey pop-up,
 * so Preview draws the same sheet on the admin page. It must save nothing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

const mockCreate = vi.fn()
const mockListAll = vi.fn()
const mockResponses = vi.fn()
vi.mock('../../../services/surveys', () => ({
  createSurvey: (...a) => mockCreate(...a),
  listAllSurveys: (...a) => mockListAll(...a),
  listSurveyResponses: (...a) => mockResponses(...a),
  setSurveyStatus: vi.fn(),
}))

import SurveysAdmin from './SurveysAdmin'

const SENT = {
  id: 'sv1',
  title: 'Help us improve ZedExams',
  intro: 'Two quick questions.',
  audience: 'both',
  status: 'active',
  createdAt: 1,
  questions: [
    { id: 'q1', type: 'rating', text: 'How are you finding ZedExams?' },
    { id: 'q2', type: 'text', text: 'What should we improve?' },
  ],
}

describe('SurveysAdmin preview', () => {
  beforeEach(() => {
    localStorage.clear()
    mockCreate.mockReset().mockResolvedValue({ ok: true, errors: [], id: 'new' })
    mockResponses.mockReset().mockResolvedValue([])
    mockListAll.mockReset().mockResolvedValue([SENT])
  })

  it('shows a sent survey as learners see it, and saves nothing', async () => {
    render(<SurveysAdmin />)
    await waitFor(() => expect(screen.getAllByTestId('survey-row')).toHaveLength(1))
    const row = screen.getByTestId('survey-row')
    fireEvent.click(row.querySelector('button'))
    const sheet = screen.getByTestId('survey-preview')
    expect(sheet).toHaveTextContent('Nothing you tap here is saved')
    expect(screen.getByRole('dialog', { name: SENT.title })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Good' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(screen.getByText('Thank you!')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('survey-preview')).not.toBeInTheDocument()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('previews the draft before it is sent', async () => {
    render(<SurveysAdmin />)
    await screen.findByTestId('survey-row')
    fireEvent.click(screen.getByRole('button', { name: 'New survey' }))
    fireEvent.click(within(screen.getByTestId('survey-form')).getByRole('button', { name: 'Preview' }))
    expect(screen.getByTestId('survey-preview')).toBeInTheDocument()
    expect(screen.getByText('What should we improve?')).toBeInTheDocument()
    expect(mockCreate).not.toHaveBeenCalled()
  })
  it('asks who gets it before it is sent, and keeps an unsent one', async () => {
    const { unmount } = render(<SurveysAdmin />)
    await screen.findByTestId('survey-row')
    expect(screen.queryByTestId('survey-form')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'New survey' }))
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Holiday' } })
    unmount()
    render(<SurveysAdmin />)
    fireEvent.click(await screen.findByRole('button', { name: 'Finish your new survey' }))
    expect(screen.getByLabelText('Title')).toHaveValue('Holiday')
    fireEvent.click(screen.getByRole('button', { name: 'Send survey' }))
    expect(mockCreate).not.toHaveBeenCalled()
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('Send this survey to all learners and teachers?')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send survey' }))
    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(localStorage).toHaveLength(0))
  })

  it('joins the same written answer, and says when answers did not load', async () => {
    mockResponses.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([
      { role: 'learner', answers: { q2: 'More games' }, createdAt: 1 }, { role: 'teacher', answers: { q2: 'more games.' }, createdAt: 2 },
    ])
    render(<SurveysAdmin />)
    fireEvent.click(await screen.findByRole('button', { name: 'See answers' }))
    expect(await screen.findByText('Could not load the answers')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('x 2')).toBeInTheDocument()
    expect(screen.getByText(/1 learner · 1 teacher/)).toBeInTheDocument()
  })
})
