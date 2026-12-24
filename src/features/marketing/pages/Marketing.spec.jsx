/** The home page: three ways in, the parents' part, and no Kwacha in the Android app. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: null, userProfile: null }) }))
let native = false
vi.mock('../../../utils/runtime', () => ({ isNativePlatform: () => native }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../components/ContactDialog', () => ({ default: () => null }))
vi.mock('../components/LiveStats', () => ({ default: () => null }))
vi.mock('../components/NewsletterSignup', () => ({ default: () => null }))
vi.mock('../../../utils/pastPapers', () => ({
  listFeaturedPapersWithQuiz: async () => [
    { id: 'p1', title: 'Grade 7 English 2025', grade: 7, subject: 'english', year: 2025, questionCount: 50, printedSpec: { durationMinutes: 60 } },
    { id: 'p2', title: 'Grade 7 Science 2025', grade: 7, subject: 'science', year: 2025 },
  ],
}))

import Marketing from './Marketing'

const show = () => render(<MemoryRouter><Marketing /></MemoryRouter>)
beforeEach(() => { native = false })

describe('home page', () => {
  it('has one way in for a learner, a teacher and a parent', () => {
    show()
    expect(screen.getByRole('link', { name: 'Try a free past paper quiz' })).toHaveAttribute('href', '/papers')
    expect(screen.getByRole('link', { name: 'I am a teacher' })).toHaveAttribute('href', '/teachers')
    expect(screen.getByRole('link', { name: 'I am a parent' })).toHaveAttribute('href', '#for-parents')
    // The headline speaks to learners and names no grade, so it stays right as grades open.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Get ready for your exams$/)
    expect(screen.getByText(/Grades 4, 5, 6 and 12 are\s+coming/)).toBeInTheDocument()
    expect(document.getElementById('for-parents')).toBeInTheDocument()
  })

  it('tells a parent how the account, paying and scores work', () => {
    show()
    const part = within(document.getElementById('for-parents'))
    expect(part.getByText(/we email you to ask for your okay/)).toBeInTheDocument()
    expect(part.getByText(/does not renew by itself/)).toBeInTheDocument()
    expect(part.getByRole('link', { name: 'See learner plans' })).toHaveAttribute('href', '/pricing#learner-plans')
    expect(part.getByRole('link', { name: 'How we keep children safe' })).toHaveAttribute('href', '/child-safety')
  })

  it('says how long a paper is, and leaves out what it does not know', async () => {
    show()
    expect(await screen.findByText('50 questions, 60 minutes')).toBeInTheDocument()
    expect(screen.getByText('Grade 7 Science 2025').parentElement.children).toHaveLength(1)
  })

  it('signs teachers up as teachers', () => {
    show()
    for (const link of screen.getAllByRole('link', { name: 'Start free' })) {
      expect(link).toHaveAttribute('href', '/register?role=teacher')
    }
  })

  it.each([false, true])('says what the Free teacher plan gives in a month, never "a day" (app: %s)', (inApp) => {
    native = inApp
    const { container } = show()
    const month = '2 lesson plans and 2 short schemes of work (2 weeks each) every month'
    expect(container.textContent.split(month)).toHaveLength(3) // the price card and the cost answer
    expect(container.textContent).not.toMatch(/a day (made )?with AI|\d+ a day\b|toolset/)
  })

  it('names no price and no mobile money in the Android app', () => {
    native = true
    show()
    expect(document.body.textContent).not.toMatch(/K\s?\d|Airtel|MoMo|Zamtel/)
  })
})
