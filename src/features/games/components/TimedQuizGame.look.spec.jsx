/**
 * THE QUIZ GAMES WEAR THE SHARED GAME LOOK (the games mock-up, 2026-12-20).
 *
 * The quiz engine kept its own header, score pills and end card after every
 * other game moved to the shared pieces, so a learner who went from Word
 * Power to a quiz game met a different game. This pins the pieces the
 * mock-up draws on a quiz question and on its end screen:
 *
 *   • the round's top bar (leave, "Question 1 of 3", sound, score, tags);
 *   • Report this question and the Aa text size button above the question;
 *   • the orange Q badge BESIDE the heading, never in its text;
 *   • "Your answer ✗" / "Right answer ✓" on the rows after an answer;
 *   • Z saying "Not quite";
 *   • stars out of 3, one points line and a leaderboard link at the end.
 *
 * What a round SCORES is not this file's business: the recorded cases in
 * TimedQuizGame.legacy.spec.jsx pin that, and none of their numbers moved.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../hooks/useAssessmentEngineFlag', () => ({
  useAssessmentEngineFlag: () => ({
    engine: false, resolved: true, final: true, live: true, latched: false,
    runner: 'game', source: 'runner-off',
  }),
}))
const { mockAuth } = vi.hoisted(() => ({ mockAuth: { currentUser: { uid: 'learner-1', displayName: 'Chanda' }, userProfile: null } }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => mockAuth,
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
  isMuted: vi.fn(() => false), toggleMute: vi.fn(() => true),
}))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../utils/clientErrorReporting', () => ({ reportClientError: vi.fn() }))
vi.mock('./SmartFeedback', () => ({ default: () => null }))
// Options are clicked by position; the deal has its own spec.
vi.mock('../lib/timedQuizCore', async (importOriginal) => ({
  ...(await importOriginal()),
  optionDisplayOrder: (count) => Array.from({ length: count }, (_, i) => i),
}))

import TimedQuizGame from './TimedQuizGame'
import { saveScore } from '../services/gamesService'
import { getTodaysChallenge, recordDailyPlay } from '../../../utils/dailyChallengeService'

/** Three questions, right at index 1, 2 and 0. Three is also the whole round. */
const GAME = Object.freeze({
  id: 'game-1',
  title: 'Times Tables Sprint',
  description: 'Answer them all.',
  subject: 'mathematics',
  grade: 4,
  type: 'timed_quiz',
  points: 10,
  questions: [
    { question: '6 x 7', options: ['36', '42', '48'], answer: '42' },
    { question: '8 x 4', options: ['24', '28', '32'], answer: '32' },
    { question: '9 x 3', options: ['27', '30', '33'], answer: '27' },
  ],
})

const mountGame = (props = {}) => render(<MemoryRouter><TimedQuizGame game={GAME} {...props} /></MemoryRouter>)
const startRound = () => fireEvent.click(screen.getByRole('button', { name: /start round/i }))
const options = () => within(document.querySelector('.grid.grid-cols-1.sm\\:grid-cols-2')).getAllByRole('button')
const beat = () => act(() => { vi.advanceTimersByTime(700) })
/** Let the end-of-round saves (all mocked promises) settle. */
const settle = async () => {
  await act(async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve() })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  mockAuth.userProfile = { role: 'learner', grade: 7, isMinor: true, guardian: { effective: { approved: true } } }
})
afterEach(() => {
  vi.useRealTimers()
})

describe('a quiz question in the shared game look', () => {
  it('Zing opens the game, in the subject\'s own words', () => {
    mountGame()
    const card = screen.getByText('Hi! I’m Zing').closest('.zx-greeting')
    expect(card.querySelector('.zing-friend')).not.toBeNull()
    expect(card.textContent).not.toMatch(/Fox|Owl|Turtle|Lion|Robot|Bee|Parrot|Game Pal/)
  })

  it('draws the round\'s top bar with where the round is, the score and the game\'s tags', () => {
    mountGame()
    startRound()
    expect(screen.getByText('Question 1 of 3')).toHaveClass('lhx-nt-label')
    expect(screen.getByRole('button', { name: 'Leave the round' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Mute game sounds' })).toBeTruthy()
    expect(document.querySelector('.lhx-nt-score').textContent).toBe('⭐ 0')
    const tags = [...document.querySelectorAll('.lhx-nt-tag')].map((el) => el.textContent)
    expect(tags).toEqual(['Times Tables Sprint', 'Mathematics'])
    // The bar counts questions DONE, so it starts empty and has no clock.
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-valuenow')).toBe('0')
    expect(bar.getAttribute('aria-valuemax')).toBe('3')
    expect(document.querySelector('.lhx-nt-top').textContent).not.toMatch(/\d\d:\d\d/)
  })

  it('moves the bar, the label and the score on with the round', () => {
    mountGame()
    startRound()
    fireEvent.click(options()[1]) // 42, right
    beat()
    expect(screen.getByText('Question 2 of 3')).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1')
    expect(document.querySelector('.lhx-nt-score').textContent).toBe('⭐ 10')
  })

  it('puts the Q badge beside the heading, and the heading is still the question alone', () => {
    mountGame()
    startRound()
    const heading = screen.getByRole('heading', { level: 2 })
    expect(heading.textContent).toBe('6 x 7')
    const badge = heading.parentElement.querySelector('.lhx-qbadge')
    expect(badge.textContent).toBe('Q1')
    expect(badge.getAttribute('aria-hidden')).toBe('true')
    expect(heading.contains(badge)).toBe(false)
  })

  it('has Report this question and the text size button above the question', () => {
    mountGame()
    startRound()
    const heading = screen.getByRole('heading', { level: 2 })
    const report = screen.getByText('Report this question')
    const size = screen.getByRole('button', { name: 'Text size: Normal' })
    const before = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(before(report, heading)).toBe(true)
    expect(before(size, heading)).toBe(true)
    // Neither is one of the answers.
    expect(options()).toHaveLength(3)
  })

  it('says in words which row was the learner\'s and which was right, and Z says "Not quite"', () => {
    mountGame()
    startRound()
    // Before an answer no row is tagged.
    expect(document.querySelectorAll('.lhx-tq-tag')).toHaveLength(0)
    fireEvent.click(options()[0]) // 36, and the answer is 42
    expect(within(options()[0]).getByText('Your answer ✗')).toBeTruthy()
    expect(within(options()[1]).getByText('Right answer ✓')).toBeTruthy()
    expect(options()[2].querySelector('.lhx-tq-tag')).toBeNull()
    // Z's bubble holds the note; the note is still its own card with the
    // right answer in words and the button that moves on.
    const note = screen.getByText('Not quite').closest('.zx-card')
    const bubble = note.closest('.lhx-zs')
    expect(bubble).toHaveClass('is-no')
    expect(bubble.querySelector('.lhx-zs-z')).toHaveAttribute('data-act', 'again')
    expect(within(note).getByText('Right answer: B. 42')).toBeTruthy()
    expect(within(note).getByRole('button', { name: 'Next question' })).toBeTruthy()
  })

  it('a right answer tags the right row only, and Z has nothing to say', () => {
    mountGame()
    startRound()
    fireEvent.click(options()[1])
    expect(within(options()[1]).getByText('Right answer ✓')).toBeTruthy()
    expect(screen.queryByText('Your answer ✗')).toBeNull()
    expect(document.querySelector('.lhx-zs')).toBeNull()
  })
})

describe('leaving a quiz round from the top bar', () => {
  it('"Keep playing" puts the learner back in the same round', () => {
    mountGame()
    startRound()
    fireEvent.click(options()[0]) // wrong, so the round waits
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep playing' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByText('Question 1 of 3')).toBeTruthy()
  })

  it('goes back to the start card and saves nothing', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[1]) // right: the 700ms beat is now pending
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    // An answer would be lost, so it asks first.
    expect(screen.getByRole('alertdialog', { name: 'Leave this game?' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(screen.getByRole('button', { name: /start round/i })).toBeTruthy()
    // The pending beat died with the round: nothing moves, nothing is saved.
    act(() => { vi.advanceTimersByTime(5_000) })
    await settle()
    expect(screen.getByRole('button', { name: /start round/i })).toBeTruthy()
    expect(saveScore).not.toHaveBeenCalled()
  })

  it('does not save a round left on its LAST question, where the beat would have ended it', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[1]); beat()
    fireEvent.click(options()[2]); beat()
    fireEvent.click(options()[0]) // the last answer; its beat would finish the round
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    act(() => { vi.advanceTimersByTime(5_000) })
    await settle()
    expect(saveScore).not.toHaveBeenCalled()
    // And the next round starts clean.
    startRound()
    expect(screen.getByText('Question 1 of 3')).toBeTruthy()
    expect(document.querySelector('.lhx-nt-score').textContent).toBe('⭐ 0')
  })

  it('tells the page when a round is on the screen, so the page can hide its own back row', async () => {
    const onPlayingChange = vi.fn()
    mountGame({ onPlayingChange })
    expect(onPlayingChange).toHaveBeenLastCalledWith(false)
    startRound()
    expect(onPlayingChange).toHaveBeenLastCalledWith(true)
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    expect(onPlayingChange).toHaveBeenLastCalledWith(false)
    startRound()
    fireEvent.click(screen.getByRole('button', { name: /end round early/i }))
    await settle()
    expect(onPlayingChange).toHaveBeenLastCalledWith(false)
  })
})

describe('the quiz end screen', () => {
  it('gives 3 stars for every question right, one points line and the leaderboard link', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[1]); beat()
    fireEvent.click(options()[2]); beat()
    fireEvent.click(options()[0]); beat()
    await settle()
    expect(screen.getByRole('img', { name: '3 of 3 stars' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Round done!')
    expect(screen.getByText('3 of 3 right')).toBeTruthy()
    const points = document.querySelector('.lhx-win-points')
    // 10 + 10 + 10, and the third in a row earns the streak bonus on top.
    const saved = saveScore.mock.calls[0][0].score
    expect(within(points).getByText(`+${saved}`)).toBeTruthy()
    expect(within(points).getByText("Added to this week's leaderboard")).toBeTruthy()
    // Nothing left to tell a learner who already has all three.
    expect(screen.queryByText('All 3 right gets 3 stars.')).toBeNull()
    expect(screen.getByRole('link', { name: 'See the leaderboard' }).getAttribute('href')).toBe('/games/leaderboard')
    // The shared end card: one orange button, the rest plain and as wide.
    const buttons = [...document.querySelectorAll('.lhx-finish .lhx-btn')]
    expect(buttons.filter((b) => b.classList.contains('lhx-btn-primary')).map((b) => b.textContent)).toEqual(['Play again'])
    expect(buttons.length).toBeGreaterThan(1)
    expect(buttons.every((b) => b.classList.contains('lhx-btn-block'))).toBe(true)
    // The old five-star row is gone: one star count on the screen.
    expect(screen.getAllByRole('img', { name: /of 3 stars/ })).toHaveLength(1)
  })

  it('gives fewer stars for a miss and says how to earn all three', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[0]) // wrong
    // Time passes while the learner reads the right answer. (The fake clock
    // only moves when told to, and the round stamps each answer with it.)
    beat()
    fireEvent.click(screen.getByRole('button', { name: 'Next question' }))
    fireEvent.click(options()[2]); beat()
    fireEvent.click(options()[0]); beat()
    await settle()
    // 2 of 3 is under 70%.
    expect(screen.getByRole('img', { name: '1 of 3 stars' })).toBeTruthy()
    expect(screen.getByText('2 of 3 right')).toBeTruthy()
    expect(screen.getByText('All 3 right gets 3 stars.')).toBeTruthy()
    // The question that went wrong, with its right answer.
    const again = screen.getByRole('region', { name: 'Look at these again' })
    expect(within(again).getAllByRole('listitem')).toHaveLength(1)
    // Buttons first, then the answers to look at.
    const play = screen.getByRole('button', { name: 'Play again' })
    expect(play.compareDocumentPosition(again) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('tells a child waiting for approval the truth about the leaderboard', async () => {
    mockAuth.userProfile = { role: 'learner', grade: 7, isMinor: true, guardian: { effective: { approved: false } } }
    saveScore.mockResolvedValueOnce({ ok: false, reason: 'permission-denied' })
    getTodaysChallenge.mockResolvedValueOnce({ game: { id: 'game-1' } })
    recordDailyPlay.mockResolvedValueOnce({ isDaily: true, bumped: true, streak: 3, longestStreak: 3 })
    mountGame()
    expect(screen.queryByText(/count on this week’s leaderboard/)).toBeNull()
    startRound()
    fireEvent.click(options()[1]); beat()
    fireEvent.click(options()[2]); beat()
    fireEvent.click(options()[0]); beat()
    await settle()
    expect(screen.queryByText("Added to this week's leaderboard")).toBeNull()
    expect(screen.getByText(/Scores are saved after your parent or guardian approves/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/permission-denied/)
    // The play itself is counted: today's challenge day is the learner's own.
    expect(recordDailyPlay).toHaveBeenCalledWith({ gameId: 'game-1', dailyGameId: 'game-1' })
  })

  it('a round ended with nothing right has no stars and claims no leaderboard points', async () => {
    mountGame()
    startRound()
    fireEvent.click(screen.getByRole('button', { name: /end round early/i }))
    await settle()
    expect(screen.getByRole('img', { name: '0 of 3 stars' })).toBeTruthy()
    const points = document.querySelector('.lhx-win-points')
    expect(within(points).getByText('+0')).toBeTruthy()
    expect(within(points).queryByText("Added to this week's leaderboard")).toBeNull()
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Good try. Let’s go again')
  })
})
