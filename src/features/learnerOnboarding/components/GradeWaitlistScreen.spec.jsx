/**
 * GradeWaitlistScreen — a learner in a grade that has not opened still has
 * something to do, and two ways out.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: { role: 'learner', grade: '5' }, logout: vi.fn() }),
}))

import GradeWaitlistScreen from './GradeWaitlistScreen'

describe('GradeWaitlistScreen', () => {
  it('names the grade, keeps it, and gives two things to do now', () => {
    render(<MemoryRouter><GradeWaitlistScreen /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Grade 5 is coming soon')
    expect(screen.getByRole('link', { name: /Zedphonics/ })).toHaveAttribute('href', '/zedphonics')
    expect(screen.getByRole('link', { name: /Grade 7 past papers/ })).toHaveAttribute('href', '/papers')
    expect(screen.getByRole('button', { name: /Change my grade/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sign out/ })).toBeInTheDocument()
  })

  it('promises no date and no message', () => {
    render(<MemoryRouter><GradeWaitlistScreen /></MemoryRouter>)
    expect(document.body.textContent).not.toMatch(/email|notify|let you know|soon as|next (week|month|term)/i)
  })
})
