import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import LearnerTrialConfirm from './LearnerTrialConfirm'

describe('LearnerTrialConfirm', () => {
  it('lists exactly what the caller says the trial opens', () => {
    render(<LearnerTrialConfirm gives={['Every note, right to the end', 'Every quiz and game']} onStart={vi.fn()} />)
    expect(screen.getAllByRole('listitem').map((li) => li.textContent))
      .toEqual(['Every note, right to the end', 'Every quiz and game'])
  })

  it('promises nothing when it is given no list', () => {
    render(<LearnerTrialConfirm onStart={vi.fn()} />)
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByText(/you get/i)).toBeNull()
  })

  it('shows the words of a refusal and does not say the trial started', async () => {
    const onStarted = vi.fn()
    const onStart = vi.fn().mockRejectedValue(new Error('ZedExams is not open for your grade yet.'))
    render(<LearnerTrialConfirm onStart={onStart} onStarted={onStarted} />)
    fireEvent.click(screen.getByRole('button', { name: 'Start my free trial' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('ZedExams is not open for your grade yet.'))
    expect(onStarted).not.toHaveBeenCalled()
  })
})
