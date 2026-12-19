/**
 * Behaviour tests for Word Power's answer choices.
 *
 * The three meanings used to be bare text, the only answers in the games
 * with no letters, so a learner could not say "I think it is B". They now
 * carry the same A/B/C badge as the duel quiz. These tests pin that the
 * letters are there, go by place, stay put once the word is answered, and
 * are not read out as part of the meaning.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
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
vi.mock('../lib/spellingSpeech', () => ({
  deviceSpeechAvailable: vi.fn(() => false),
  speechAvailable: vi.fn(() => false),
  speakRecorded: vi.fn(),
  stopSpeech: vi.fn(),
}))

import WordPowerGame from './WordPowerGame'

const GAME = { id: 'english_word_power_g7', title: 'Word Power', type: 'word_power', grade: 7, subject: 'english' }

// One word, so the three meanings on screen are known.
const BANK = [
  {
    word: 'drought',
    meaning: 'a long time with no rain',
    sentence: 'The drought dried up the river.',
    wrong: ['a heavy storm', 'a kind of crop'],
  },
]
const MEANINGS = ['a heavy storm', 'a kind of crop', 'a long time with no rain']
const NOW = () => new Date('2026-12-18T08:00:00Z')

function renderGame() {
  return render(
    <MemoryRouter>
      <WordPowerGame game={GAME} bank={BANK} now={NOW} />
    </MemoryRouter>,
  )
}

const choices = () => within(screen.getByRole('group', { name: 'Choose the meaning' })).getAllByRole('button')
const letters = () => choices().map((b) => b.querySelector('.lhx-opt-letter')?.textContent)

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
})

describe('WordPowerGame answer letters', () => {
  it('letters the three meanings A, B, C by place', () => {
    renderGame()
    expect(choices()).toHaveLength(3)
    // They used to render as bare text with no badge at all.
    expect(letters()).toEqual(['A', 'B', 'C'])
    expect(choices().map((b) => b.querySelector('.lhx-opt-text')?.textContent).sort()).toEqual(MEANINGS)
  })

  it('keeps the letter out of what a screen reader says', () => {
    renderGame()
    for (const button of choices()) {
      expect(button.querySelector('.lhx-opt-letter')).toHaveAttribute('aria-hidden', 'true')
    }
    // The name is the meaning alone, so "A a heavy storm" is never read out.
    for (const meaning of MEANINGS) {
      expect(screen.getByRole('button', { name: meaning })).toBeInTheDocument()
    }
  })

  it('keeps every letter in place once the word is answered', () => {
    renderGame()
    const before = choices().map((b) => b.textContent)
    fireEvent.click(screen.getByRole('button', { name: 'a heavy storm' }))
    expect(letters()).toEqual(['A', 'B', 'C'])
    expect(choices().map((b) => b.textContent)).toEqual(before)
    // The marks the letter badges take their colour from.
    expect(screen.getByRole('button', { name: 'a heavy storm' }).className).toContain('is-no')
    expect(screen.getByRole('button', { name: 'a long time with no rain' }).className).toContain('is-ok')
    expect(screen.getByRole('button', { name: 'a kind of crop' }).className).not.toMatch(/is-(ok|no)/)
  })
})
