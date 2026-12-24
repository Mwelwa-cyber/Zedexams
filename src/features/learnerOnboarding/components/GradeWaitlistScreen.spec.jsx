/**
 * GradeWaitlistScreen — a learner in a grade that has not opened still has
 * something to do, and two ways out.
 */
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const logout = vi.fn()
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: { role: 'learner', grade: '5' }, logout: (...a) => logout(...a) }),
}))

import GradeWaitlistScreen from './GradeWaitlistScreen'

describe('GradeWaitlistScreen', () => {
  it('names the grade, keeps it, and gives two things to do now', () => {
    render(<MemoryRouter><GradeWaitlistScreen /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Grade 5 is coming soon')
    expect(screen.getByRole('link', { name: /Zedphonics/ })).toHaveAttribute('href', '/zedphonics')
    expect(screen.getByRole('link', { name: /Grade 7 past papers/ })).toHaveAttribute('href', '/papers?grade=7')
    expect(screen.getByRole('button', { name: /Change my grade/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sign out/ })).toBeInTheDocument()
  })

  it('asks before signing out, and staying is the main button', () => {
    render(<MemoryRouter><GradeWaitlistScreen /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /Sign out/ }))
    expect(logout).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Stay signed in' }))
    expect(logout).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Sign out/ }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sign out' }))
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('promises no date and no message', () => {
    render(<MemoryRouter><GradeWaitlistScreen /></MemoryRouter>)
    expect(document.body.textContent).not.toMatch(/email|notify|let you know|soon as|next (week|month|term)/i)
  })
})
