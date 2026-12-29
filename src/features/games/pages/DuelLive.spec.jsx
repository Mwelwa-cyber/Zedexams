/**
 * DuelLive — the live race's promises: only raw answer indexes ever
 * leave the client (the server grades), the search can always be
 * cancelled (leaving the queue), the result shows the SERVER's scores,
 * a signed-out or guardian-blocked visitor gets a refusal that names
 * why, nobody is queued before agreeing to the one-time live-race
 * agreement, and racers appear only as their race nickname.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('firebase/firestore', () => ({ serverTimestamp: () => 'SERVER_TS' }))
vi.mock('../lib/gameSounds', () => ({
  playCorrect: vi.fn(), playWrong: vi.fn(), playWin: vi.fn(), primeSounds: vi.fn(), isMuted: () => false,
}))

let mockUser
let mockProfile
const updateProfileFields = vi.fn()
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: mockUser, userProfile: mockProfile, updateProfileFields }),
}))

const svc = {
  cancel: vi.fn(),
  matchUnsub: vi.fn(),
  onMatched: null,
  onMatchChange: null,
  submitted: null,
  submits: 0,
  submitError: null,
  submitGate: null,
  submitResponse: { done: true },
}
vi.mock('../services/duelService', () => ({
  watchLobby: (grade, onChange) => { onChange(svc.lobby); return () => {} },
  joinQueue: ({ onMatched }) => { svc.joined += 1; svc.onMatched = onMatched; return svc.cancel },
  watchMatch: (id, onChange) => { svc.onMatchChange = onChange; return svc.matchUnsub },
  submitAnswers: (matchId, answers) => {
    svc.submitted = { matchId, answers }
    svc.submits += 1
    if (svc.submitError) return Promise.reject(svc.submitError)
    if (svc.submitGate) return svc.submitGate
    return Promise.resolve(svc.submitResponse)
  },
}))

import DuelLive from './DuelLive'

const MATCH = {
  id: 'm1',
  players: ['me', 'them'],
  names: { me: 'Swift Kudu', them: 'Brave Zebra' },
  state: 'active',
  scores: {},
  questions: [
    { question: '6 × 7 = ?', options: ['42', '36'], answer: '42' },
    { question: '8 × 5 = ?', options: ['30', '40'], answer: '40' },
  ],
}

function mount() {
  return render(
    <MemoryRouter initialEntries={['/games/duel/live']}>
      <Routes>
        <Route path="/games/duel/live" element={<DuelLive />} />
        <Route path="/games" element={<div>GAMES HUB</div>} />
        <Route path="/games/duel" element={<div>RACE ZED</div>} />
        <Route path="/games/bee" element={<div>SPELLING BEE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.useRealTimers()
  mockUser = { uid: 'me' }
  mockProfile = { displayName: 'Mulenga M', grade: 7, role: 'learner', liveRaceAgreement: { version: 1 } }
  updateProfileFields.mockReset()
  updateProfileFields.mockResolvedValue(undefined)
  svc.joined = 0
  svc.cancel.mockClear()
  svc.matchUnsub.mockClear()
  svc.onMatched = null
  svc.onMatchChange = null
  svc.submitted = null
  svc.submits = 0
  svc.submitError = null
  svc.submitGate = null
  svc.submitResponse = { done: true }
  svc.lobby = null
})

async function raceToEnd({ keepClock = false } = {}) {
  vi.useFakeTimers()
  mount()
  act(() => { svc.onMatched('m1') })
  act(() => { svc.onMatchChange(MATCH) })
  // VS countdown: 3 → 2 → 1 → GO → race. Each tick schedules the next
  // inside the state update, so the clock advances one step per act().
  for (let i = 0; i < 5; i += 1) act(() => { vi.advanceTimersByTime(1000) })
  expect(screen.getByText('6 × 7 = ?')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /42/ }))
  act(() => { vi.advanceTimersByTime(700) })
  fireEvent.click(screen.getByRole('button', { name: /30/ }))
  await act(async () => { vi.advanceTimersByTime(700); await Promise.resolve() })
  if (!keepClock) vi.useRealTimers()
}

describe('DuelLive', () => {
  it('invites sign-in instead of a queue nobody can join', () => {
    mockUser = null
    mount()
    expect(screen.getByText(/Sign in to race another learner/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', expect.stringContaining('/login'))
    expect(screen.getByRole('link', { name: 'Race Zing instead' })).toHaveAttribute('href', '/games/duel')
  })

  it('a learner who has not agreed sees the agreement and is NOT queued', () => {
    delete mockProfile.liveRaceAgreement
    mount()
    expect(screen.getByText('Before your first live race')).toBeInTheDocument()
    expect(screen.getByText(/Never your name, photo or school/)).toBeInTheDocument()
    expect(screen.getByText(/no chat and no voice/)).toBeInTheDocument()
    expect(svc.joined).toBe(0)
  })

  it('agreeing saves the current agreement version on the profile', async () => {
    delete mockProfile.liveRaceAgreement
    mount()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /I agree/ }))
    })
    expect(updateProfileFields).toHaveBeenCalledWith({
      liveRaceAgreement: { version: 1, agreedAt: 'SERVER_TS' },
    })
  })

  it('"Not now" goes back to the games without queueing', () => {
    delete mockProfile.liveRaceAgreement
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.getByText('GAMES HUB')).toBeInTheDocument()
    expect(svc.joined).toBe(0)
  })

  it('the search screen says how many other learners in the grade are online', () => {
    svc.lobby = { online: 3, onlineUpdatedAtMs: Date.now(), waitingSince: [Date.now()] }
    mount()
    expect(screen.getByText('2 other Grade 7 learners are online now.')).toBeInTheDocument()
  })

  it('the search screen says so plainly when nobody else is online', () => {
    svc.lobby = { online: 1, onlineUpdatedAtMs: Date.now() }
    mount()
    expect(screen.getByText(/No other Grade 7 learners are online right now/)).toBeInTheDocument()
  })

  it('without a lobby count the search screen is unchanged', () => {
    mount()
    expect(screen.queryByText(/online/)).toBeNull()
  })

  it('after half a minute with nobody it offers other games, and keeps looking', () => {
    vi.useFakeTimers()
    mount()
    act(() => { vi.advanceTimersByTime(29_000) })
    expect(screen.queryByRole('button', { name: 'Race Zing instead' })).toBeNull()
    act(() => { vi.advanceTimersByTime(2_000) })
    expect(screen.getByRole('button', { name: 'Challenge a friend to Spelling Bee' })).toBeInTheDocument()
    // Still in the queue: a match found now opens the race.
    expect(svc.cancel).not.toHaveBeenCalled()
    act(() => { svc.onMatched('m1') })
    act(() => { svc.onMatchChange(MATCH) })
    expect(screen.getByText('Brave Zebra')).toBeInTheDocument()
  })

  it('picking Race Zing leaves the queue and opens it', () => {
    vi.useFakeTimers()
    mount()
    act(() => { vi.advanceTimersByTime(31_000) })
    fireEvent.click(screen.getByRole('button', { name: 'Race Zing instead' }))
    expect(screen.getByText('RACE ZED')).toBeInTheDocument()
    expect(svc.cancel).toHaveBeenCalled()
  })

  it('offers no Spelling Bee to a grade it is not open for', () => {
    mockProfile.grade = 6
    vi.useFakeTimers()
    mount()
    act(() => { vi.advanceTimersByTime(31_000) })
    expect(screen.getByRole('button', { name: 'Race Zing instead' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Spelling Bee/ })).toBeNull()
  })

  it('asks before leaving a race', () => {
    vi.useFakeTimers()
    mount()
    act(() => { svc.onMatched('m1') })
    act(() => { svc.onMatchChange(MATCH) })
    for (let i = 0; i < 5; i += 1) act(() => { vi.advanceTimersByTime(1000) })
    fireEvent.click(screen.getByRole('button', { name: 'Leave the race' }))
    expect(screen.getByRole('alertdialog', { name: 'Leave this race?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep racing' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByText('6 × 7 = ?')).toBeInTheDocument()
  })

  it('cancelling the search leaves the queue', () => {
    mount()
    expect(screen.getByText('Finding an opponent…')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(svc.cancel).toHaveBeenCalled()
    expect(screen.getByText('GAMES HUB')).toBeInTheDocument()
  })

  it('a match shows the VS screen with race nicknames only, never the real name', () => {
    mount()
    act(() => { svc.onMatched('m1') })
    act(() => { svc.onMatchChange(MATCH) })
    expect(screen.getByText('Brave Zebra')).toBeInTheDocument()
    expect(screen.getByText('as Swift Kudu')).toBeInTheDocument()
    expect(screen.queryByText(/Mulenga/)).toBeNull()
    expect(screen.getByText(/server keeps score/)).toBeInTheDocument()
  })

  it('marks a wrong pick and the right answer with a cross and a tick, not colour alone', () => {
    vi.useFakeTimers()
    try {
      mount()
      act(() => { svc.onMatched('m1') })
      act(() => { svc.onMatchChange(MATCH) })
      for (let i = 0; i < 5; i += 1) act(() => { vi.advanceTimersByTime(1000) })
      expect(document.querySelector('.lhx-opt-mark')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /36/ }))
      expect(screen.getByRole('button', { name: /36/ })).toHaveTextContent('✗')
      expect(screen.getByRole('button', { name: /42/ })).toHaveTextContent('✓')
      expect(screen.getByRole('img', { name: 'Your answer, wrong' })).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'Right answer' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('submits RAW answer indexes — never a score', async () => {
    await raceToEnd()
    expect(svc.submitted).toEqual({ matchId: 'm1', answers: [0, 0] })
    const sent = JSON.stringify(svc.submitted)
    expect(sent).not.toMatch(/score/i)
  })

  it('finishing first waits for the opponent instead of inventing their bar', async () => {
    svc.submitResponse = { done: false }
    await raceToEnd()
    expect(screen.getByText(/Brave Zebra is still racing/)).toBeInTheDocument()
  })

  it('while waiting, shows the learner their own graded score', async () => {
    svc.submitResponse = { done: false, score: 10 }
    await raceToEnd()
    expect(screen.getByText('10')).toBeInTheDocument()
  })

  it('a late reply never takes the learner off the result', async () => {
    let reply
    svc.submitGate = new Promise((resolve) => { reply = resolve })
    await raceToEnd()
    const done = { ...MATCH, state: 'done', scores: { me: 20, them: 10 }, winner: 'me', draw: false }
    act(() => { svc.onMatchChange(done) })
    expect(screen.getByText('You won!')).toBeInTheDocument()
    await act(async () => { reply({ done: false, score: 20 }) })
    expect(screen.getByText('You won!')).toBeInTheDocument()
  })

  it('a failed hand-in keeps the answers and sends the same ones again', async () => {
    svc.submitError = new Error('internal')
    await raceToEnd()
    expect(screen.getByText(/They are still here/)).toBeInTheDocument()
    svc.submitError = null
    svc.submitResponse = { done: false, score: 10 }
    svc.submitted = null
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })) })
    expect(svc.submitted).toEqual({ matchId: 'm1', answers: [0, 0] })
    expect(svc.submits).toBe(2)
    expect(screen.getByText(/Brave Zebra is still racing/)).toBeInTheDocument()
  })

  it('a hand-in the server already has counts as handed in', async () => {
    svc.submitError = new Error('already_submitted')
    await raceToEnd()
    expect(screen.getByText(/Brave Zebra is still racing/)).toBeInTheDocument()
  })

  it('says time ran out when the match no longer takes answers', async () => {
    svc.submitError = new Error('match_expired')
    await raceToEnd()
    expect(screen.getByText(/Time ran out for this race/)).toBeInTheDocument()
  })

  it('stops waiting for an opponent who left once the match limit has passed', async () => {
    svc.submitResponse = { done: false, score: 10 }
    await raceToEnd({ keepClock: true })
    expect(screen.getByText(/still racing/)).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(10 * 60 * 1000) })
    expect(screen.getByText(/didn’t finish in time/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Race someone else' })).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('the result shows the SERVER’s graded scores and verdict', async () => {
    await raceToEnd()
    act(() => {
      svc.onMatchChange({
        ...MATCH,
        state: 'done',
        scores: { me: 10, them: 20 },
        winner: 'them',
        draw: false,
      })
    })
    await waitFor(() => expect(screen.getByText('Brave Zebra takes it!')).toBeInTheDocument())
    expect(screen.getByText('10')).toBeInTheDocument()
    expect(screen.getByText('20')).toBeInTheDocument()
  })
})
