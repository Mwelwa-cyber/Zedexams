/**
 * LearnerProfilePage.spec — the prototype-v6 "My Profile" view (step 10).
 * Pins: real-data hero (name, grade · term · school), the guardian chip
 * only when a guardian actually approved, the level, XP bar maths and
 * streak inside that one card, the earned-then-locked badge shelf with
 * its count, the this-week line, and that each way out is on the page
 * once (the Settings cog, the My progress link, Sign out).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }))

const logout = vi.fn().mockResolvedValue()
let mockProfile
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: mockProfile, logout }),
}))

vi.mock('../../../hooks/useLearnerStats', () => ({
  default: () => ({
    stats: { xp: 520, currentStreak: 12, lastActivityDate: new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10) },
    // levelFromXp(520): Level 4 (450) → next Level 5 at 700
    level: {
      level: 4, title: 'Achiever', totalXp: 520,
      nextLevel: { level: 5, threshold: 700 },
      xpInLevel: 70, xpToNext: 250, xpRemaining: 180, progress: 28,
    },
    loading: false,
  }),
}))

vi.mock('../hooks/useWeeklySummary', () => ({
  default: () => ({ quizzes: 5, games: 9, topics: 7, loading: false }),
}))

vi.mock('../../../utils/gameBadgesService', () => ({
  getMyGameBadges: vi.fn().mockResolvedValue({
    byId: { 'first-game': { awardedAt: 1 }, 'on-fire': { awardedAt: 2 } },
    userId: 'u1',
  }),
}))

// The calendar is NOT mocked. It used to be — a two-export stub of
// `moeCalendar` that returned `{ number: 2, phase: 'in-term' }` on every
// date — and a stub cannot fail the way the real thing did: the bug was the
// real calendar not being consulted at all, so a fake one agreeing with the
// expectation proved nothing. The clock is frozen instead, and the two dates
// below are the two states a learner is ever in.
const IN_TERM = new Date('2026-05-25T09:00:00')  // Term 2, week 3
const HOLIDAY = new Date('2026-08-20T09:00:00')  // between Term 2 and Term 3

import LearnerProfilePage from './LearnerProfilePage'
import { GAME_BADGES } from '../../../data/gameBadges'

function renderProfile() {
  return render(
    <MemoryRouter initialEntries={['/profile']}>
      <Routes>
        <Route path="/profile" element={<LearnerProfilePage />} />
        <Route path="/settings" element={<div>SETTINGS ROUTE</div>} />
        <Route path="/login" element={<div>LOGIN ROUTE</div>} />
        <Route path="/dashboard" element={<div>HOME ROUTE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(IN_TERM)
  logout.mockClear()
  mockProfile = {
    role: 'learner',
    displayName: 'Milton Phiri',
    grade: '7',
    school: 'Kabulonga Primary',
    guardian: { consentStatus: 'granted' },
  }
})

afterEach(() => {
  vi.useRealTimers()
})

describe('LearnerProfilePage (prototype-v6)', () => {
  it('renders the hero from real profile data, with the guardian chip when approved', async () => {
    renderProfile()
    expect(screen.getByText('Milton Phiri')).toBeInTheDocument()
    expect(screen.getByText('Grade 7 · Term 2 · Kabulonga Primary')).toBeInTheDocument()
    expect(screen.getByText('✅ Guardian verified')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('2 won · See all')).toBeInTheDocument()) // badge count
  })

  it('says the school is closed during a holiday instead of naming a term flatly', () => {
    // The reported bug, at this altitude: on 20 August the line read
    // "Grade 7 · Term 1". Term 2 is the work the learner is revising and the
    // holiday is why school is shut — the line has to carry both.
    vi.setSystemTime(HOLIDAY)
    renderProfile()
    expect(screen.getByText('Grade 7 · Term 2 · holiday · Kabulonga Primary')).toBeInTheDocument()
    // The page, not the sidebar's Terms list, which names all three terms.
    expect(within(document.querySelector('.lhx-page')).queryByText(/Term 1/)).not.toBeInTheDocument()
  })

  it('never claims guardian verification it does not have', () => {
    mockProfile = { ...mockProfile, guardian: null }
    renderProfile()
    expect(screen.queryByText('✅ Guardian verified')).not.toBeInTheDocument()
  })

  it('shows the learner ladder once, inside the identity card: level, XP bar maths and streak', () => {
    renderProfile()
    const card = within(document.querySelector('.lhx-prof-hero'))
    expect(card.getByText('Level 4 · Achiever')).toBeInTheDocument()
    expect(card.getByText('520 / 700 XP')).toBeInTheDocument()
    expect(card.getByText('180 XP to Level 5')).toBeInTheDocument()
    expect(card.getByText('🔥 12 day streak')).toBeInTheDocument()
    expect(card.getByRole('progressbar', { name: /next level/i })).toHaveAttribute('aria-valuenow', '28')
    // The level is not repeated in a tile of its own.
    expect(screen.getAllByText(/Level 4/)).toHaveLength(1)
    expect(document.querySelector('.lhx-prof-stat')).toBeNull()
  })

  it('the sticker shelf lists the whole catalogue, won first, the rest grey with a lock', async () => {
    renderProfile()
    await waitFor(() => {
      // Every catalogue badge is on the shelf by name.
      for (const b of GAME_BADGES) expect(screen.getByText(b.name)).toBeInTheDocument()
    })
    const medals = document.querySelectorAll('.lhx-badge-chip .lhx-sticker')
    expect(medals.length).toBe(GAME_BADGES.length)
    expect(document.querySelectorAll('.lhx-sticker.is-off').length).toBe(GAME_BADGES.length - 2)
    // Earned come first.
    expect(medals[0].classList.contains('is-won')).toBe(true)
    expect(medals[1].classList.contains('is-won')).toBe(true)
  })

  it('shows this week as one line from the weekly summary, with the way to My progress', () => {
    renderProfile()
    const week = screen.getByRole('region', { name: 'This week' })
    expect(week.querySelector('.lhx-prof-week').textContent).toBe('5 quizzes9 games7 topics')
    expect(within(week).getByRole('link', { name: 'My progress' })).toHaveAttribute('href', '/progress')
  })

  it('the sticker count opens the Sticker Collection', async () => {
    renderProfile()
    const link = await screen.findByRole('link', { name: /2 stickers won: open your Sticker Collection/ })
    expect(link).toHaveAttribute('href', '/games/stickers')
  })

  it('Settings is on the page once (the cog), and Sign out logs out then lands on /login', async () => {
    renderProfile()
    const page = within(document.querySelector('.lhx-page'))
    expect(page.queryByRole('button', { name: /settings/i })).toBeNull()
    fireEvent.click(page.getByRole('link', { name: 'Settings' }))
    expect(screen.getByText('SETTINGS ROUTE')).toBeInTheDocument()

    renderProfile()
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
    // Asked first, and staying is one tap.
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Stay signed in' }))
    expect(logout).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(screen.getByText('LOGIN ROUTE')).toBeInTheDocument())
    expect(logout).toHaveBeenCalled()
  })
})
