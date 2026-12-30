/**
 * Behaviour tests for Race Zing! (learner redesign step 7): the VS
 * screen presents Zing honestly (COMPUTER COACH tag + the no-other-players
 * line) and counts down into the race, the race scores answers by the
 * quiz family's 20 × combo against a five-question draw from a real
 * timed_quiz doc, the result compares the learner to Zing's precomputed
 * timeline, only the LEARNER'S half is saved through the kept backend,
 * and rematch starts a fresh race.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { uid: 'learner-1', displayName: 'Mahenga' },
    userProfile: { displayName: 'Mahenga', grade: 4 },
  }),
}))
vi.mock('../services/gamesService', () => ({
  listGames: vi.fn(),
  saveScore: vi.fn(async () => ({ ok: true, id: 'score-1' })),
  reportGameStart: vi.fn(),
  readRoundBaseline: vi.fn(async () => ({})),
  readRoundOutcome: vi.fn(async () => ({ levelChange: null, personalBest: null })),
}))
// The deletion list the seed fallback is filtered by. Mocked for the same
// reason as the services around it — the real module reaches Firestore —
// and empty here, so the fallback behaviour these tests assert is unchanged.
vi.mock('../../../utils/gameTombstones', () => ({
  loadDeletedGameIds: () => Promise.resolve(new Set()),
  resetDeletedGameCache: () => {},
  isDeletedGame: () => false,
}))
vi.mock('../../../utils/gameBadgesService', () => ({
  evaluateAndAwardGameBadges: vi.fn(async () => ({ newlyEarned: [] })),
}))
vi.mock('../../../utils/dailyChallengeService', () => ({
  getTodaysChallenge: vi.fn(async () => ({ game: null })),
  recordDailyPlay: vi.fn(async () => ({ isDaily: false })),
}))
vi.mock('../lib/gameSounds', () => ({
  playCorrect: vi.fn(),
  playWrong: vi.fn(),
  playWin: vi.fn(),
  primeSounds: vi.fn(),
  isMuted: () => false,
}))

import DuelRace from './DuelRace'
import { listGames, saveScore, reportGameStart } from '../services/gamesService'

// One eligible quiz. The correct answer for `Qi: i + 1 = ?` is `i + 1`,
// derivable from the on-screen question — the race deals each question's
// options in a fresh order (duelCore.shuffleQuestionOptions), so a test
// races perfectly (or misses deliberately) by TEXT, never by position.
const QUIZ = {
  id: 'math_quiz_g4',
  title: 'Quick Maths',
  subject: 'mathematics',
  grade: 4,
  type: 'timed_quiz',
  questions: Array.from({ length: 6 }, (_, i) => ({
    question: `Q${i}: ${i} + 1 = ?`,
    options: [String(i + 1), String(i + 2), String(i + 3)],
    answer: String(i + 1),
  })),
}

function renderDuel() {
  return render(
    <MemoryRouter initialEntries={['/games/duel']}>
      <DuelRace />
    </MemoryRouter>,
  )
}

/** Flush the load effect's promises — findBy* polls hang under fake
 * timers, so the mocked listGames resolves through act instead. */
async function settleLoad() {
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
}

/** VS → race: run the 3-2-1-GO! countdown out. Each tick schedules the
 * next from its own effect re-run, so the clock advances stepwise (the
 * same idiom as the legacy TimedQuiz spec's runOutTheClock). */
async function throughCountdown() {
  await settleLoad()
  screen.getByText('COMPUTER COACH')
  for (let i = 0; i < 6; i += 1) {
    await act(async () => { vi.advanceTimersByTime(900) })
  }
}

/** The CURRENT question's correct answer text, read off the screen —
 * `Qi: i + 1 = ?` answers `i + 1`. The deal means no position is safe. */
function currentAnswerText() {
  const q = document.querySelector('.lhx-quiz-q').textContent
  return String(Number(q.match(/^Q(\d+):/)[1]) + 1)
}
const optionButtons = () => [...document.querySelectorAll('.lhx-opt')]
const correctOption = () =>
  optionButtons().find((b) => b.querySelector('.lhx-opt-text').textContent === currentAnswerText())
const aWrongOption = () =>
  optionButtons().find((b) => b.querySelector('.lhx-opt-text').textContent !== currentAnswerText())

/** Answer the current question correctly, through the reveal beat. */
async function answerCorrectly() {
  fireEvent.click(correctOption())
  await act(async () => { vi.advanceTimersByTime(750) })
}

beforeEach(() => {
  vi.clearAllMocks()
  listGames.mockResolvedValue([QUIZ])
})

describe('DuelRace', () => {
  it('presents Zing honestly on the VS screen and counts down into the race', async () => {
    vi.useFakeTimers()
    try {
      renderDuel()
      await settleLoad()
      expect(screen.getByRole('heading', { level: 1, name: 'Race Zing!' })).toBeInTheDocument()
      expect(screen.getByText('COMPUTER COACH')).toBeInTheDocument()
      expect(screen.getByText(/no other players involved/)).toBeInTheDocument()
      expect(screen.getByText(/CHALLENGE MODE · GRADE 4/)).toBeInTheDocument()
      for (let i = 0; i < 6; i += 1) {
        await act(async () => { vi.advanceTimersByTime(900) })
      }
      expect(reportGameStart).toHaveBeenCalledWith(QUIZ)
      expect(screen.getByText(/QUESTION 1 OF 5/)).toBeInTheDocument()
      // Both racers on the strip, Zing on the computer's side.
      expect(screen.getByLabelText('Zing')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not tell a learner to keep a lead they do not have', async () => {
    // One fixed line, "Keep your lead over Zing!", used to show at 0–0.
    vi.useFakeTimers()
    try {
      renderDuel()
      await throughCountdown()
      const strip = screen.getByLabelText('Race scores')
      expect(within(strip).getAllByText('0')).toHaveLength(2)
      expect(screen.getByText('You and Zing are level. Take the lead!')).toBeInTheDocument()
      expect(screen.queryByText('Keep your lead over Zing!')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('scores 20 × combo on correct answers and shows the verdict colours', async () => {
    vi.useFakeTimers()
    try {
      renderDuel()
      await throughCountdown()
      const strip = () => screen.getByLabelText('Race scores')
      // First correct: +20.
      fireEvent.click(correctOption())
      expect(document.querySelector('.lhx-opt.is-correct')).not.toBeNull()
      await act(async () => { vi.advanceTimersByTime(750) })
      expect(within(strip()).getByText('20')).toBeInTheDocument()
      // Second correct: +40 → 60.
      await answerCorrectly()
      expect(within(strip()).getByText('60')).toBeInTheDocument()
      // A miss paints the pick red and the right answer green, resets combo.
      fireEvent.click(aWrongOption())
      expect(document.querySelector('.lhx-opt.is-wrong')).not.toBeNull()
      expect(document.querySelector('.lhx-opt.is-correct')).not.toBeNull()
      // Never by colour alone: each carries its own mark, and no other does.
      const mark = (state) => within(document.querySelector(`.lhx-opt.${state}`)).getByRole('img')
      expect(mark('is-wrong')).toHaveTextContent('✗')
      expect(mark('is-wrong')).toHaveAccessibleName('Your answer, wrong')
      expect(mark('is-correct')).toHaveTextContent('✓')
      expect(mark('is-correct')).toHaveAccessibleName('Right answer')
      expect(document.querySelectorAll('.lhx-opt-mark')).toHaveLength(2)
      await act(async () => { vi.advanceTimersByTime(750) })
      expect(screen.getByText('🔥 x1')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a finished race lands on the result, saving ONLY the learner half against the source game', async () => {
    vi.useFakeTimers()
    try {
      renderDuel()
      await throughCountdown()
      // Perfect run: 20+40+60+80+100 = 300.
      for (let i = 0; i < 5; i += 1) await answerCorrectly()
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      const youCard = screen.getByText('You').closest('.lhx-duel-end-box')
      expect(within(youCard).getByText('300')).toBeInTheDocument()
      expect(screen.getByText(/This was a practice race with Zing\./)).toBeInTheDocument()
      expect(saveScore).toHaveBeenCalledTimes(1)
      const saved = saveScore.mock.calls[0][0]
      expect(saved).toMatchObject({ game: QUIZ, score: 300, correct: 5, wrong: 0, bestStreak: 5 })
      expect('zed' in saved).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('rematch returns to the countdown and a fresh race saves a second round', async () => {
    vi.useFakeTimers()
    try {
      renderDuel()
      await throughCountdown()
      for (let i = 0; i < 5; i += 1) await answerCorrectly()
      fireEvent.click(screen.getByRole('button', { name: 'Race again' }))
      expect(screen.getByText('COMPUTER COACH')).toBeInTheDocument()
      for (let i = 0; i < 6; i += 1) {
        await act(async () => { vi.advanceTimersByTime(900) })
      }
      expect(screen.getByText(/QUESTION 1 OF 5/)).toBeInTheDocument()
      for (let i = 0; i < 5; i += 1) await answerCorrectly()
      expect(saveScore).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('has a way out from the first moment of the countdown, and asks nothing yet', async () => {
    renderDuel()
    await screen.findByText('COMPUTER COACH')
    fireEvent.click(screen.getByRole('button', { name: 'Leave the race' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('with no quiz able to field a race, says so instead of inventing content', async () => {
    listGames.mockResolvedValue([{ id: 'tiny', type: 'timed_quiz', grade: 4, questions: [] }])
    renderDuel()
    expect(await screen.findByText(/No race can start right now/)).toBeInTheDocument()
    expect(saveScore).not.toHaveBeenCalled()
  })
})
