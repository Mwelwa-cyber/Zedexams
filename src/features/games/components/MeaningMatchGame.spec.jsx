/**
 * Behaviour tests for the prototype-v3 Meaning Match engine (learner
 * redesign step 4): the round starts on mount with the game doc's own
 * pairs (words left, meanings shuffled right and never self-solving),
 * tap word → tap meaning locks a match for 20 × combo, a wrong pairing
 * shakes, resets the combo and says in words which pairing was wrong, a
 * second miss on the same word SHOWS the right pair for no points, a
 * cleared board deals the next, and clearing the LAST board of the fixed
 * set lands on the shared win screen with the round saved through the
 * KEPT backend plumbing (saveScore via useGameFinish).
 *
 * There is no countdown (PROMPT 7b), and the last test here is what
 * pins that: the round is ended by finishing the work, and the saved
 * `timeSpent` is the learner's MEASURED elapsed seconds rather than a
 * fixed round length. A clock creeping back in would have to end a
 * round these tests never finish.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'learner-1', displayName: 'Chanda' } }),
}))
vi.mock('../services/gamesService', () => ({
  saveScore: vi.fn(async () => ({ ok: true, id: 'score-1' })),
  reportGameStart: vi.fn(),
  readRoundBaseline: vi.fn(async () => ({})),
  readRoundOutcome: vi.fn(async () => ({ levelChange: null, personalBest: null })),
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
  isMuted: vi.fn(() => false),
  toggleMute: vi.fn(() => true),
}))

import MeaningMatchGame from './MeaningMatchGame'
import { saveScore, reportGameStart } from '../services/gamesService'
import { ROUND_BOARDS } from '../lib/meaningMatchCore'

// Two pairs → two-chip boards, so a test can name what is on screen.
const GAME = {
  id: 'math_memory_g6',
  title: 'Fraction Match',
  type: 'memory_match',
  grade: 6,
  subject: 'mathematics',
  questions: [
    { question: '1/2', answer: '50%' },
    { question: '1/4', answer: '25%' },
  ],
}

function renderGame() {
  return render(
    <MemoryRouter>
      <MeaningMatchGame game={GAME} />
    </MemoryRouter>,
  )
}

const wordsCol = () => screen.getByLabelText('Words')
const meaningsCol = () => screen.getByLabelText('Meanings')

// The line under the play area after a miss. Found by class, not by role:
// the badge pop-up is a second, always-mounted status region on the page.
const feedback = () => document.querySelector('.lhx-wp-feedback')

function matchPair(word, meaning) {
  fireEvent.click(within(wordsCol()).getByRole('button', { name: word }))
  fireEvent.click(within(meaningsCol()).getByRole('button', { name: meaning }))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('MeaningMatchGame', () => {
  it('starts on mount: words left, meanings right, the funnel reported', () => {
    renderGame()
    expect(reportGameStart).toHaveBeenCalledWith(GAME)
    expect(screen.getByText('MATCH THE WORD TO ITS MEANING')).toBeInTheDocument()
    expect(within(wordsCol()).getAllByRole('button').map((b) => b.textContent).sort()).toEqual(['1/2', '1/4'])
    expect(within(meaningsCol()).getAllByRole('button').map((b) => b.textContent).sort()).toEqual(['25%', '50%'])
  })

  it('numbers a locked pair the same on its word and its meaning, in the order pairs lock', () => {
    renderGame()
    const badge = (col, name) => within(col).getByRole('button', { name }).querySelector('.lhx-mm-no')
    expect(document.querySelector('.lhx-mm-no')).toBeNull()
    matchPair('1/4', '25%')
    expect(badge(wordsCol(), '1/4')).toHaveTextContent('1')
    expect(badge(meaningsCol(), '25%')).toHaveTextContent('1')
    // The number is for the eye: the chip's name is still only its word.
    expect(badge(wordsCol(), '1/4')).toHaveAttribute('aria-hidden', 'true')
    expect(badge(wordsCol(), '1/2')).toBeNull()
    matchPair('1/2', '50%')
    expect(badge(wordsCol(), '1/2')).toHaveTextContent('2')
    expect(badge(meaningsCol(), '50%')).toHaveTextContent('2')
  })

  it('a correct pairing pays 20, locks both chips, and a cleared board deals the next', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      matchPair('1/2', '50%')
      expect(screen.getByText('⭐ 20')).toBeInTheDocument()
      expect(within(wordsCol()).getByText('1/2').className).toContain('is-matched')
      // Second pair clears the board — combo ×2 pays 40 more.
      matchPair('1/4', '25%')
      expect(screen.getByText('⭐ 60')).toBeInTheDocument()
      // Progress through the set, where the countdown used to be.
      expect(screen.getByText('Pair 3 of 8')).toBeInTheDocument()
      expect(screen.getByText('combo ×3')).toBeInTheDocument()
      // 500ms later a fresh board is dealt, chips unlocked.
      await act(async () => { vi.advanceTimersByTime(550) })
      expect(within(wordsCol()).getAllByRole('button').every((b) => !b.disabled)).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a wrong pairing shakes both chips, says which pairing was wrong, and keeps the word picked', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      matchPair('1/2', '25%')
      expect(screen.getByText('⭐ 0')).toBeInTheDocument()
      expect(within(wordsCol()).getByText('1/2').className).toContain('is-wrong')
      expect(within(meaningsCol()).getByText('25%').className).toContain('is-wrong')
      // In words, not only a red shake — and how close the reveal is.
      expect(feedback()).toHaveAttribute('role', 'status')
      expect(feedback()).toHaveTextContent('Not this one.')
      expect(feedback()).toHaveTextContent('1/2 does not go with “25%”. Try another one.')
      expect(feedback()).toHaveTextContent('One more miss and you will see the right pair.')
      await act(async () => { vi.advanceTimersByTime(550) })
      expect(within(wordsCol()).getByText('1/2').className).not.toContain('is-wrong')
      // Nothing is shown yet, and the line does not go away on a timer.
      expect(document.querySelector('.is-shown')).toBeNull()
      await act(async () => { vi.advanceTimersByTime(600_000) })
      expect(feedback()).toHaveTextContent('Not this one.')
      // The word is still picked, so the recovery is ONE tap — and it still
      // scores, at the restarted ×1 combo.
      expect(within(wordsCol()).getByRole('button', { name: '1/2' })).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(within(meaningsCol()).getByRole('button', { name: '50%' }))
      expect(screen.getByText('⭐ 20')).toBeInTheDocument()
      expect(feedback()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('the second miss on the same word shows the right pair in green and pays nothing', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      matchPair('1/2', '25%')
      await act(async () => { vi.advanceTimersByTime(550) })
      // The word is still picked; the same wrong meaning again is miss two.
      fireEvent.click(within(meaningsCol()).getByRole('button', { name: '25%' }))
      expect(within(meaningsCol()).getByText('25%').className).toContain('is-wrong')
      await act(async () => { vi.advanceTimersByTime(550) })

      // It used to shake for ever and never say what the word went with.
      const word = within(wordsCol()).getByRole('button', { name: '1/2' })
      const meaning = within(meaningsCol()).getByRole('button', { name: '50%' })
      expect(word.className).toContain('is-matched')
      expect(word.className).toContain('is-shown')
      expect(meaning.className).toContain('is-shown')
      expect(word).toBeDisabled()
      expect(meaning).toBeDisabled()
      expect(feedback()).toHaveTextContent('Here is the right pair.')
      expect(feedback()).toHaveTextContent('1/2 goes with “50%”.')
      expect(feedback()).toHaveTextContent('No points for this pair.')
      // Shown, not earned: no points, combo back at ×1, but the set moves on.
      expect(screen.getByText('⭐ 0')).toBeInTheDocument()
      expect(screen.getByText('Pair 2 of 8')).toBeInTheDocument()
      expect(screen.getByText('combo ×1')).toBeInTheDocument()
      // The wrongly tapped meaning belongs to the other word and stays in play.
      expect(within(meaningsCol()).getByRole('button', { name: '25%' })).not.toBeDisabled()

      // The line is there to be read: no timer takes it or the board away.
      await act(async () => { vi.advanceTimersByTime(600_000) })
      expect(feedback()).toHaveTextContent('1/2 goes with “50%”.')
      expect(screen.queryByText('Meaning Match done!')).not.toBeInTheDocument()

      // The other pair is still the learner's to match, and a shown pair
      // counts towards clearing the board.
      matchPair('1/4', '25%')
      expect(screen.getByText('⭐ 20')).toBeInTheDocument()
      expect(within(meaningsCol()).getByText('25%').className).not.toContain('is-shown')
      await act(async () => { vi.advanceTimersByTime(550) })
      expect(within(wordsCol()).getAllByRole('button').every((b) => !b.disabled)).toBe(true)
      expect(document.querySelector('.is-shown')).toBeNull()
      expect(feedback()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('misses are counted per word: one miss each on two words shows nothing', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      matchPair('1/2', '25%')
      await act(async () => { vi.advanceTimersByTime(550) })
      matchPair('1/4', '50%')
      await act(async () => { vi.advanceTimersByTime(550) })
      expect(document.querySelector('.is-shown')).toBeNull()
      expect(feedback()).toHaveTextContent('1/4 does not go with “50%”. Try another one.')
      expect(feedback()).toHaveTextContent('One more miss and you will see the right pair.')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a shown pair is saved as two wrong answers, never as a correct one', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      matchPair('1/2', '25%')
      await act(async () => { vi.advanceTimersByTime(550) })
      fireEvent.click(within(meaningsCol()).getByRole('button', { name: '25%' }))
      await act(async () => { vi.advanceTimersByTime(550) })
      matchPair('1/4', '25%')
      await act(async () => { vi.advanceTimersByTime(550) })
      for (let board = 1; board < ROUND_BOARDS; board += 1) {
        matchPair('1/2', '50%')
        matchPair('1/4', '25%')
        await act(async () => { vi.advanceTimersByTime(550) })
      }
      expect(screen.getByText('Meaning Match done!')).toBeInTheDocument()
      expect(screen.getByText(/You matched 7 pairs/)).toBeInTheDocument()
      expect(saveScore).toHaveBeenCalledTimes(1)
      expect(saveScore.mock.calls[0][0]).toMatchObject({
        // Seven matched pairs at 20 × combo, combo climbing 1…7 after the
        // two misses reset it. The shown pair pays nothing.
        game: GAME, score: 560, correct: 7, wrong: 2, bestStreak: 7,
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('no clock ever ends the round — a learner can sit on one board indefinitely', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      matchPair('1/2', '50%')
      // Ten minutes of thinking. Under the old 60-second countdown this round
      // was over nine minutes ago; now nothing has happened at all.
      await act(async () => { vi.advanceTimersByTime(600_000) })
      expect(screen.queryByText('Meaning Match done!')).not.toBeInTheDocument()
      expect(saveScore).not.toHaveBeenCalled()
      // And the round is still playable.
      matchPair('1/4', '25%')
      expect(screen.getByText('⭐ 60')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('clearing the last board of the set lands on the win screen and saves through the kept backend', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      // Two pairs a board × ROUND_BOARDS boards. The pool recycles, so every
      // board deals the same two pairs — which is what lets the test name them.
      for (let board = 0; board < ROUND_BOARDS; board += 1) {
        matchPair('1/2', '50%')
        matchPair('1/4', '25%')
        await act(async () => { vi.advanceTimersByTime(550) })
      }
      expect(screen.getByText('Meaning Match done!')).toBeInTheDocument()
      expect(screen.getByText(/You matched 8 pairs/)).toBeInTheDocument()
      expect(saveScore).toHaveBeenCalledTimes(1)
      expect(saveScore.mock.calls[0][0]).toMatchObject({
        // 20 × combo, combo climbing 1…8 across the whole set.
        game: GAME, score: 720, correct: 8, wrong: 0, bestStreak: 8,
      })
      // MEASURED, not a fixed round length: the clock stopped when the round
      // ended — 500ms into the last board's clear beat, not at the end of it.
      // The number a slower learner produces is simply larger, and nothing
      // scores on it.
      const endedAtMs = (ROUND_BOARDS - 1) * 550 + 500
      expect(saveScore.mock.calls[0][0].timeSpent).toBe(Math.round(endedAtMs / 1000))
    } finally {
      vi.useRealTimers()
    }
  })
})
