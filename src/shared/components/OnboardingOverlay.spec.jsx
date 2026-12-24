/**
 * The first-visit card is a real dialog: Escape and the Android back button
 * close it, it opens once per device, and never over another dialog.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import OnboardingOverlay from './OnboardingOverlay'
import { QuizzesHubTour, GamesHubTour } from './learnerTours'
import { handleBackPress, __resetBackHandlers } from '../utils/backHandlerCore'

const STEPS = [
  { id: 'a', title: 'First', body: 'One thing.', icon: 'x' },
  { id: 'b', title: 'Second', body: 'Another thing.', icon: 'y' },
]

beforeEach(() => {
  localStorage.clear()
  __resetBackHandlers()
})

describe.each(['default', 'learner'])('OnboardingOverlay (%s)', (tone) => {
  const mount = () => render(<OnboardingOverlay tone={tone} steps={STEPS} storageKey="k" finishLabel="Done" />)

  it('is a labelled dialog that Escape closes for good', () => {
    const first = mount()
    const dialog = screen.getByRole('dialog', { name: 'First' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription('One thing.')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem('k')).toBe('true')
    first.unmount()
    mount()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes on the Android back button', () => {
    mount()
    let handled
    act(() => { handled = handleBackPress() })
    expect(handled).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('walks the steps and finishes', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /Next/ }))
    expect(screen.getByRole('dialog', { name: 'Second' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not open over another dialog, and is not marked as seen', () => {
    render(<div role="dialog" aria-modal="true" aria-label="Other" />)
    mount()
    expect(screen.queryByRole('dialog', { name: 'First' })).toBeNull()
    expect(localStorage.getItem('k')).toBeNull()
  })
})

describe('the learner tours', () => {
  it('say nothing the pages do not have', () => {
    const quizzes = render(<QuizzesHubTour />)
    expect(quizzes.container.textContent).not.toMatch(/topic chips|a day|unlimited/i)
    quizzes.unmount()
    render(<GamesHubTour />)
    fireEvent.click(screen.getByRole('button', { name: /Next/ }))
    expect(screen.getByRole('dialog').textContent).not.toMatch(/global|my badges/i)
  })
})
