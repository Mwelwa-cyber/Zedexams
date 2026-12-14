/**
 * SurveysAdmin — the Preview button. Admins never get the real survey pop-up,
 * so Preview draws the same sheet on the admin page. It must save nothing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

const mockCreate = vi.fn()
const mockListAll = vi.fn()
vi.mock('../../../services/surveys', () => ({
  createSurvey: (...a) => mockCreate(...a),
  listAllSurveys: (...a) => mockListAll(...a),
  listSurveyResponses: vi.fn().mockResolvedValue([]),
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
    mockCreate.mockReset()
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
    await waitFor(() => expect(mockListAll).toHaveBeenCalled())
    fireEvent.click(screen.getAllByRole('button', { name: 'Preview' })[0])
    expect(screen.getByTestId('survey-preview')).toBeInTheDocument()
    expect(screen.getByText('What should we improve?')).toBeInTheDocument()
    expect(mockCreate).not.toHaveBeenCalled()
  })
})
