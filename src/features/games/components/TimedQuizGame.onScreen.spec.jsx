/**
 * THE NEXT TAP IS ON THE SCREEN (the 2026-12-20 size check, on the live site).
 *
 * Three things a 360px phone showed that no other spec could: every one of
 * them was right in the markup and wrong on the glass.
 *
 *   1. "Start round" was the LAST thing on the ready card, under the mascot,
 *      a decorative icon, the title, the description and four rule lines. On
 *      a phone it was below the fold; on a 768px laptop, on its bottom edge.
 *   2. After a wrong answer the round waits for "Next question" — and that
 *      note mounts under four answer rows that already fill a phone screen.
 *      The round sat waiting for a tap the learner could not see.
 *   3. A learner who scrolled to reach "Start round" kept that scroll into
 *      the round, with the progress bar and the score above the screen.
 *
 * jsdom has no layout and does not implement `scrollIntoView`, so these
 * assert the ORDER of the ready card and the scroll REQUESTS the round makes
 * — the two things the fix consists of.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../hooks/useAssessmentEngineFlag', () => ({
  useAssessmentEngineFlag: () => ({
    engine: false, resolved: true, final: true, live: true, latched: false,
    runner: 'game', source: 'runner-off',
  }),
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'learner-1', displayName: 'Chanda' } }),
}))
vi.mock('../services/gamesService', () => ({
  shuffle: (arr) => arr.slice(),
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
  playCorrect: vi.fn(), playWrong: vi.fn(), playWin: vi.fn(),
  playStreak: vi.fn(), primeSounds: vi.fn(),
  // The round's top bar (GameTopBar) has the sound switch.
  isMuted: vi.fn(() => false), toggleMute: vi.fn(() => true),
}))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../utils/clientErrorReporting', () => ({ reportClientError: vi.fn() }))
vi.mock('./Leaderboard', () => ({ default: () => null }))
vi.mock('./SmartFeedback', () => ({ default: () => null }))
// Options are clicked by position; the deal has its own spec.
vi.mock('../lib/timedQuizCore', async (importOriginal) => ({
  ...(await importOriginal()),
  optionDisplayOrder: (count) => Array.from({ length: count }, (_, i) => i),
}))

import TimedQuizGame from './TimedQuizGame'

const GAME = Object.freeze({
  id: 'game-1',
  title: 'Ratio & Percentage',
  description: 'Sharing, percentages and rates.',
  subject: 'mathematics',
  grade: 7,
  type: 'timed_quiz',
  points: 15,
  questions: [
    { question: '6 x 7', options: ['36', '42', '48'], answer: '42' },
    { question: '8 x 4', options: ['24', '28', '32'], answer: '32' },
    { question: '9 x 3', options: ['27', '30', '33'], answer: '27' },
  ],
})

const mountGame = () => render(<MemoryRouter><TimedQuizGame game={GAME} /></MemoryRouter>)
const startButton = () => screen.getByRole('button', { name: /start round/i })
const options = () => within(document.querySelector('.grid.grid-cols-1.sm\\:grid-cols-2')).getAllByRole('button')
const comesBefore = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

/** Every scroll the round asks for: which node, and how. */
let scrolls = []
/** Where the top of the round is said to sit; jsdom itself always says 0. */
let roundTop = 0

beforeEach(() => {
  scrolls = []
  roundTop = 0
  Element.prototype.scrollIntoView = function scrollIntoView(how) {
    scrolls.push({ node: this, how })
  }
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({
    top: roundTop, bottom: roundTop + 600, left: 0, right: 360, width: 360, height: 600, x: 0, y: roundTop, toJSON: () => ({}),
  }))
})

afterEach(() => {
  vi.restoreAllMocks()
  delete Element.prototype.scrollIntoView
})

describe('TimedQuizGame keeps the next tap on the screen', () => {
  it('puts "Start round" above the rules, not under them', () => {
    mountGame()
    const rules = screen.getByText(/no clock, take your time/i).closest('ul')
    expect(comesBefore(startButton(), rules)).toBe(true)
    // The title and what the game is about still come first.
    expect(comesBefore(screen.getByRole('heading', { level: 2 }), startButton())).toBe(true)
    expect(comesBefore(screen.getByText('Sharing, percentages and rates.'), startButton())).toBe(true)
    // All four rule lines are still on the card.
    expect(within(rules).getAllByRole('listitem')).toHaveLength(4)
  })

  it('drops the decorative icon on a phone, where it pushed the button down', () => {
    mountGame()
    const card = startButton().closest('.zx-card')
    const icon = [...card.children].find((node) => node.tagName === 'SPAN' && node.querySelector('svg'))
    expect(icon).toBeTruthy()
    expect(icon.className).toMatch(/(^|\s)hidden(\s|$)/)
    expect(icon.className).toMatch(/(^|\s)sm:grid(\s|$)/)
  })

  it('brings the "Not quite" note and its button into view after a wrong answer', () => {
    mountGame()
    fireEvent.click(startButton())
    scrolls = []
    fireEvent.click(options()[0]) // 36, and the answer is 42
    const note = screen.getByText('Not quite').closest('.zx-card')
    expect(within(note).getByRole('button', { name: 'Next question' })).toBeTruthy()
    // Exactly one request, across every render that wrong pick caused: the
    // ref has a stable identity, so a learner who scrolls back up to re-read
    // the question is not dragged down again by the next re-render.
    expect(scrolls).toHaveLength(1)
    expect(scrolls[0].node).toBe(note)
    expect(scrolls[0].how).toEqual({ block: 'nearest', behavior: 'smooth' })
  })

  it('does not scroll after a right answer', () => {
    mountGame()
    fireEvent.click(startButton())
    scrolls = []
    fireEvent.click(options()[1])
    expect(screen.queryByText('Not quite')).toBeNull()
    expect(scrolls).toEqual([])
  })

  it('brings the top of the round back when it started above the screen', () => {
    mountGame()
    roundTop = -180 // the learner had scrolled the ready card
    fireEvent.click(startButton())
    expect(scrolls).toHaveLength(1)
    expect(scrolls[0].how).toEqual({ block: 'start' })
    expect(scrolls[0].node.querySelector('.lhx-nt-score')).toBeTruthy()
  })

  it('leaves a round that already fits exactly where it is', () => {
    mountGame()
    fireEvent.click(startButton())
    expect(scrolls).toEqual([])
  })
})
