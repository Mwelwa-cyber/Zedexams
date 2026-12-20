/**
 * The notes "pick your grade" welcome is on the learner look (2026-12-20):
 * an `.lhx` page, no cream canvas, no near-black hard-edged tiles, and the
 * same behaviour (Continue stays off until a grade is picked).
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ updateLearnerGrade: vi.fn().mockResolvedValue(undefined) }),
}))

import { LearnerOnboarding } from './LearnerOnboarding'

describe('LearnerOnboarding — learner look', () => {
  it('draws the welcome on the learner page and keeps Continue off until a grade is picked', () => {
    const { container } = render(<LearnerOnboarding user={{ displayName: 'Chanda Phiri', email: 'c@example.com' }} />)
    expect(container.querySelector('.lhx')).not.toBeNull()
    expect(container.querySelector('.note-page-cream')).toBeNull()
    expect(container.innerHTML).not.toMatch(/0F1B2D/i)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hi Chanda, pick your grade')

    const go = screen.getByRole('button', { name: 'Continue to my notes' })
    expect(go).toBeDisabled()
    const firstActive = container.querySelector('.notes-grade:not(:disabled)')
    fireEvent.click(firstActive)
    expect(firstActive).toHaveAttribute('aria-pressed', 'true')
    expect(go).not.toBeDisabled()
  })
})
