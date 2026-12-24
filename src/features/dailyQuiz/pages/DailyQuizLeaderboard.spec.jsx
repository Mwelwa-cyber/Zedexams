/** The Today's Quiz board says what it is, for which dates, and never a false 0. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'me' }, userProfile: { grade: 7 } }),
}))
const getWeeklyBoard = vi.fn()
vi.mock('../services/dailyQuizService', () => ({
  getWeeklyBoard: (...a) => getWeeklyBoard(...a),
  getMyWeekEntry: () => Promise.resolve({ uid: 'me', points: 60, daysPlayed: 2 }),
  countAheadOnBoard: () => Promise.resolve(0),
  weekIdFor: () => '2026-W52',
}))

import DailyQuizLeaderboard from './DailyQuizLeaderboard'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-23T09:00:00Z'))
})
afterEach(() => { vi.useRealTimers() })

const mount = () => render(
  <MemoryRouter initialEntries={['/daily/leaderboard']}>
    <Routes>
      <Route path="/daily/leaderboard" element={<DailyQuizLeaderboard />} />
      <Route path="/daily" element={<p>QUIZ PAGE</p>} />
    </Routes>
  </MemoryRouter>,
)

describe('DailyQuizLeaderboard', () => {
  it('has a title, the week in dates and a way back', async () => {
    getWeeklyBoard.mockResolvedValue([{ uid: 'me', points: 60, displayName: 'Chanda M.' }])
    const { container } = mount()
    expect(screen.getByRole('heading', { level: 1, name: 'Today’s Quiz leaderboard' })).toBeInTheDocument()
    expect(screen.getByText('Grade 7 · This week, 21 to 27 December')).toBeInTheDocument()
    expect(await screen.findByText('You')).toBeInTheDocument()
    expect(container.textContent).not.toContain('2026-W52')
    fireEvent.click(screen.getByRole('button', { name: 'Back to Today’s Quiz' }))
    expect(await screen.findByText('QUIZ PAGE')).toBeInTheDocument()
  })

  it('shows dashes, not zeros, while loading and when the board fails', async () => {
    getWeeklyBoard.mockRejectedValue(new Error('offline'))
    const { container } = mount()
    const values = () => [...container.querySelectorAll('.dq-stat-v')].map((n) => n.textContent)
    expect(values()).toEqual(['—', '—', '—'])
    expect(await screen.findByText(/couldn’t load the board/)).toBeInTheDocument()
    expect(values()).toEqual(['—', '—', '—'])
  })

  it('puts the top three on the podium, the rest in rows, and the learner below the top ten', async () => {
    const others = Array.from({ length: 11 }, (_, i) => ({ uid: `u${i}`, points: 200 - i * 10, displayName: `Learner ${i}` }))
    getWeeklyBoard.mockResolvedValue([...others, { uid: 'me', points: 10, displayName: 'Chanda M.' }])
    mount()
    const podium = await screen.findByRole('list', { name: 'Top three this week' })
    expect([...podium.children].map((li) => li.textContent.includes('Learner 0'))).toEqual([false, true, false])
    const rows = document.querySelectorAll('.lhx-rank-row')
    expect(rows).toHaveLength(8) // places 4 to 10, then the learner
    expect(rows[7].className).toContain('is-me')
    expect(rows[7].textContent).toContain('12')
    expect(rows[7].textContent).toContain('You')
  })
})
