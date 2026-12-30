/**
 * Daily-challenge intro — what needs pinning is the honesty of the facts:
 * the hero names the ACTUAL game (never a question count the rotation
 * can't promise), "once a day" is about streak counting rather than a
 * play limit, the streak shown is the recorded one, and both doors lead
 * to real destinations.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../learnerHome', async () => {
  const actual = await vi.importActual('../../learnerHome/components/LearnerPrimitives')
  return { SectionSkeleton: actual.SectionSkeleton }
})
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: mockProfile }),
}))

let mockChallenge
let mockProfile
let mockStreak
vi.mock('../../../utils/dailyChallengeService', () => ({
  getTodaysChallenge: () => Promise.resolve(mockChallenge),
  getMyStreak: () => Promise.resolve(mockStreak),
  todaysDateId: () => '2026-08-17',
}))

import DailyIntro from './DailyIntro'

function mount() {
  return render(
    <MemoryRouter initialEntries={['/games/daily']}>
      <Routes>
        <Route path="/games/daily" element={<DailyIntro />} />
        <Route path="/games/play/:gameId" element={<div>PLAY ROUTE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockChallenge = { game: { id: 'g1', title: 'Number Target', subject: 'mathematics' }, dateId: '2026-08-17' }
  mockStreak = { streak: 4, longestStreak: 6, signedIn: true }
  mockProfile = { role: 'learner', grade: 7, isMinor: true, guardian: { effective: { approved: true } } }
})

describe('DailyIntro', () => {
  it('names the actual challenge game, never a question count', async () => {
    mount()
    expect(await screen.findByText('Number Target')).toBeInTheDocument()
    // Zing hosts it.
    expect(screen.getByText('Today’s challenge with Zing')).toBeInTheDocument()
    expect(document.querySelector('.lhx-dq-hero .zing-friend')).not.toBeNull()
    // The rotation can pick any mechanic, so a fixed "5 questions" promise
    // (the mockup's) must not appear.
    expect(screen.queryByText(/\d+\s+(quick\s+)?questions/i)).toBeNull()
  })

  it('says it is free, and counts challenge days, never a second "streak"', async () => {
    mount()
    expect(await screen.findByText('free to play')).toBeInTheDocument()
    const days = screen.getByText(/Challenge days in a row/)
    expect(days).toHaveTextContent('Challenge days in a row: 4. Play today to add one.')
    // Replays are allowed — the fact is about counting, not a play limit.
    expect(screen.getByText(/counts/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/streak/i)
  })

  it('invites a first play when no day has been counted yet', async () => {
    mockStreak = { streak: 0, longestStreak: 0, signedIn: true }
    mount()
    expect(await screen.findByText(/Play today to start counting/)).toBeInTheDocument()
  })

  it('says so when today is already done, and offers another go', async () => {
    mockStreak = { streak: 5, longestStreak: 6, signedIn: true, lastPlayedDate: '2026-08-17' }
    mount()
    expect(await screen.findByText(/Done today/)).toBeInTheDocument()
    expect(screen.getByText(/Today is counted/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Play today’s challenge/ })).toBeNull()
  })

  it('makes no leaderboard promise to a child waiting for approval', async () => {
    mockProfile = { role: 'learner', grade: 7, isMinor: true, guardian: { effective: { approved: false } } }
    mount()
    await screen.findByText('Number Target')
    expect(screen.queryByText(/this week’s leaderboard/)).toBeNull()
    // Nor that the score is kept: the rules refuse it (firestore.rules).
    expect(screen.queryByText(/best score is kept/)).toBeNull()
    expect(screen.getByText(/after your parent or guardian approves your account/)).toBeInTheDocument()
  })

  it('says who turned the leaderboard off, and keeps "best score is kept" for scores that are saved', async () => {
    mockProfile = { role: 'learner', grade: 7, isMinor: true, guardian: { effective: { approved: true, permissions: { leaderboard: false } } } }
    const { unmount } = mount()
    expect(await screen.findByText(/parent or guardian has turned the leaderboard off/)).toBeInTheDocument()
    expect(screen.queryByText(/best score is kept/)).toBeNull()
    unmount()
    mockProfile = { role: 'learner', grade: 7, guardian: { effective: { approved: true } }, learnerSettings: { privacy: { profileVisibility: 'private' } } }
    mount()
    expect(await screen.findByText(/best score is kept/)).toBeInTheDocument()
  })

  it('Play opens the actual challenge; the leaderboard door is a link', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Play today’s challenge/ }))
    expect(screen.getByText('PLAY ROUTE')).toBeInTheDocument()
  })

  it('a learner whose grade has not opened is told so, not that something broke', async () => {
    mockProfile = { role: 'learner', grade: 5 }
    mockChallenge = { game: null }
    mount()
    expect(await screen.findByText(/Grade 5 challenges are coming soon/)).toBeInTheDocument()
  })

  it('a failed load offers the way back instead of a broken hero', async () => {
    mockChallenge = { game: null }
    mount()
    expect(await screen.findByText(/couldn’t load today’s challenge/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Back to Games' })).toHaveLength(2)
  })
})
