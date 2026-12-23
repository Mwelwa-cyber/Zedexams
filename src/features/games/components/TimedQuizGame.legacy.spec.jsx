/**
 * The LEGACY path — flag off — after the round reducer was extracted.
 *
 * `timedQuizRound.js` replaced eight `useState`s that every learner's round
 * runs through today, whether or not the Assessment Engine flag is on. So the
 * extraction has to be proved on the OLD path first: the engine cutover is
 * behind a switch nobody has flipped, and this is not.
 *
 * Each case below was run against BOTH the pre-extraction component and this
 * one, and the results are recorded in the PR. Where they differ, the
 * difference is stated in the test rather than smoothed over.
 *
 * The flag is mocked OFF for every case here — this file is about the code path
 * a learner is on right now.
 *
 * The round no longer has a CLOCK (PROMPT 7b). Every case that used to end a
 * round by burning `GAME.timer` seconds now ends it either by finishing the
 * set (`answerTheSet`) or by the learner's own "End round early" button
 * (`endRoundEarly`), and one case exists purely to prove no clock came back.
 * The arithmetic under test — the streak bonus, the quarter-value penalty, the
 * floor at zero, the rounding — is untouched by that change and still pinned
 * here against the same recorded numbers.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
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
  // start() reports the round for the game_started/game_completed pair. Mocked
  // here because this factory REPLACES the module: a missing export is
  // undefined, and calling it throws inside start(), which unmounts the game
  // and surfaces as "container is null" rather than as a missing mock.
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
// These recorded cases click options by POSITION, against the fixture's
// stored order. The option deal (optionDisplayOrder — the answer must not
// always render at A) is its own behaviour with its own spec,
// TimedQuizGame.optionOrder.spec.jsx; here it is pinned to identity so the
// recorded picks keep naming the options they were recorded against.
vi.mock('../lib/timedQuizCore', async (importOriginal) => ({
  ...(await importOriginal()),
  optionDisplayOrder: (count) => Array.from({ length: count }, (_, i) => i),
}))

import TimedQuizGame from './TimedQuizGame'
import { saveScore } from '../services/gamesService'

/**
 * Three questions, correct at index 1, 2 and 0. `points: 10`, so a correct
 * answer is +10 (no streak bonus below three) and a wrong one is −2.
 *
 * Three questions is also the whole ROUND: `resolveRoundLength` caps the set
 * at the pool, so answering all three ends it. `timer` is left on the doc on
 * purpose — real game documents still carry it — and every test here would
 * fail if anything started counting it again.
 */
const GAME = Object.freeze({
  id: 'game-1',
  title: 'Times Tables Sprint',
  description: 'Answer as many as you can.',
  subject: 'mathematics',
  grade: 4,
  type: 'timed_quiz',
  timer: 10,
  points: 10,
  questions: [
    { question: '6 x 7', options: ['36', '42', '48'], answer: '42' },
    { question: '8 x 4', options: ['24', '28', '32'], answer: '32' },
    { question: '9 x 3', options: ['27', '30', '33'], answer: '27' },
  ],
})

function mountGame() {
  return render(<MemoryRouter><TimedQuizGame game={GAME} /></MemoryRouter>)
}

const startRound = () => fireEvent.click(screen.getByRole('button', { name: /start round/i }))
const optionCard = () => document.querySelector('.grid.grid-cols-1.sm\\:grid-cols-2')
const options = () => within(optionCard()).getAllByRole('button')
// The score is in the round's top bar now ("⭐ 15"), where every game shows it.
const scoreValue = () => document.querySelector('.lhx-nt-score').textContent.replace('⭐ ', '')
const wrongValue = () => screen.getByText('Wrong').parentElement.querySelector('.font-display').textContent

const questionText = () => screen.getByRole('heading', { level: 2 }).textContent
/** The button that ends the wait after a WRONG answer — null when none is up. */
const moveOnButton = () => screen.queryByRole('button', { name: /^(next question|see my score)$/i })

/**
 * Get past the answer just given, the way a learner does.
 *
 * After a RIGHT answer that is the 700ms reveal beat, as it always was. After
 * a WRONG one the round no longer moves on by itself — it names the right
 * answer and waits — so the learner's tap on the move-on button is what
 * advances the deck. Burning the beat first is deliberate: it proves, on every
 * wrong pick in this file, that the beat alone did not move the round on (the
 * button would be gone and the click below would have nothing to press).
 *
 * The recorded numbers the cases below pin are untouched by this: the wait
 * changes WHEN the round moves on, never what it scored.
 */
function advancePastReveal() {
  act(() => { vi.advanceTimersByTime(700) })
  const waiting = moveOnButton()
  if (waiting) fireEvent.click(waiting)
}

/**
 * End the round the way a learner who has had enough does — the button.
 *
 * This replaced `runOutTheClock()`, which burned `GAME.timer` seconds to reach
 * `finish()` through the countdown effect. There is no countdown any more
 * (PROMPT 7b), so the only two ways out of a round are finishing the set and
 * this button, and every test that used to need a partly-played round to END
 * uses this one.
 */
async function endRoundEarly() {
  fireEvent.click(screen.getByRole('button', { name: /end round early/i }))
  await flushFinish()
}

/**
 * Answer the whole set, which reaches `finish()` the ordinary way.
 *
 * `picks` is one option index per question. The reveal beat after the LAST
 * answer is what ends the round, so this always runs one more than it clicks.
 */
async function answerTheSet(picks) {
  for (const index of picks) {
    fireEvent.click(options()[index])
    advancePastReveal()
  }
  await flushFinish()
}

/**
 * `finish()` is async — it awaits `readRoundBaseline` before `saveScore` and
 * then three more calls after it. Advancing fake timers runs the countdown but
 * not the microtask queue, so without this the assertions read `saveScore`
 * before it has been reached.
 */
async function flushFinish() {
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('TimedQuizGame — the legacy path, after the reducer extraction', () => {
  it('the old card still serves and still scores', async () => {
    mountGame()
    startRound()
    expect(optionCard()).not.toBeNull()
    fireEvent.click(options()[1])
    expect(scoreValue()).toBe('10')
  })

  // ── 1. rapid / double selection ────────────────────────────────────────────

  it('a second click on the SAME question is ignored, however fast', async () => {
    // `pick()`'s guard is `picked !== null`, and after the first click React has
    // committed `picked` before the next event is dispatched — so the second
    // click returns early rather than scoring twice.
    mountGame()
    startRound()
    const rows = options()
    fireEvent.click(rows[1])
    fireEvent.click(rows[1])
    fireEvent.click(rows[0])
    fireEvent.click(rows[2])
    expect(scoreValue()).toBe('10')
    expect(wrongValue()).toBe('0')
  })

  it('two clicks dispatched inside ONE React batch score once, not twice', async () => {
    // The case `picked !== null` cannot catch: inside one batch both handlers
    // run before React commits, so both read `picked === null`.
    //
    // Measured against the pre-extraction component, BOTH versions were wrong
    // here and neither was protection:
    //
    //   • before — functional updates (`setScore(s => s + gained)`,
    //     `setCorrect(c => c + 1)`), so both clicks APPLIED: one question
    //     landed as `correct: 1` AND `wrong: 1`, score 8;
    //   • after the extraction alone — the reducer reads the render's value, so
    //     the second write REPLACED the first and the correct answer vanished,
    //     score 0.
    //
    // Fixed properly rather than pinned: `pick()` now claims a synchronous ref
    // before touching state, so the second call is refused outright. First
    // answer wins, exactly as a learner would expect, and the question is
    // counted once.
    mountGame()
    startRound()
    const rows = options()
    act(() => {
      rows[1].click()
      rows[2].click()
    })
    expect(scoreValue()).toBe('10')
    expect(wrongValue()).toBe('0')
  })

  it('the synchronous guard releases for the NEXT question', async () => {
    // The other half of a lock: one that is never released turns the round into
    // a single-question game. The reveal beat is what advances the deck.
    mountGame()
    startRound()
    fireEvent.click(options()[1])
    advancePastReveal()
    fireEvent.click(options()[2])
    expect(scoreValue()).toBe('20')
  })

  it('and it releases for a fresh round, not just a fresh question', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[1])
    await endRoundEarly()
    fireEvent.click(screen.getByRole('button', { name: /play again/i }))
    fireEvent.click(options()[1])
    expect(scoreValue()).toBe('10')
  })

  // ── 2. the last answer of the round ────────────────────────────────────────

  it('NO CLOCK ends the round — the set does', async () => {
    // The regression this whole change exists to prevent. Ten minutes of fake
    // time on one question: under the old `timer: 10` countdown the round was
    // over nine minutes and fifty seconds ago, and the learner's one answer was
    // scored without them ever choosing to stop.
    mountGame()
    startRound()
    act(() => { vi.advanceTimersByTime(600_000) })
    expect(saveScore).not.toHaveBeenCalled()
    // Still playing, and the answer given after all that thinking still scores.
    fireEvent.click(options()[1])
    expect(scoreValue()).toBe('10')
  })

  it('the last answer of the set is counted in the saved round', async () => {
    mountGame()
    startRound()
    await answerTheSet([1, 2, 2])
    expect(saveScore).toHaveBeenCalledTimes(1)
    // Third answer wrong: 10 + 10 − 2.
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 18, correct: 2, wrong: 1 })
  })

  it('ending early with a reveal still on screen saves that answer too', async () => {
    // The tightest version: the round ends while the last answer is still
    // inside its 700ms reveal beat, so `finish()` runs without the deck having
    // advanced. Both the old five-state read and the one-value read take the
    // same render's numbers, so this was and is counted.
    mountGame()
    startRound()
    fireEvent.click(options()[1])
    await endRoundEarly()
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 10, correct: 1 })
  })

  // ── 3. unanswered questions ────────────────────────────────────────────────

  it('unanswered questions are not penalised — only answers count', async () => {
    // A round ended early leaves questions unseen. They must not enter
    // `wrong`, and they must not enter the accuracy denominator: stopping is
    // not the same as getting the rest wrong, and there is no per-question
    // penalty for leaving before the end of the set.
    mountGame()
    startRound()
    fireEvent.click(options()[1])
    await endRoundEarly()
    const saved = saveScore.mock.calls[0][0]
    expect(saved.wrong).toBe(0)
    expect(saved.correct).toBe(1)
    expect(saved.accuracy).toBe(100)
  })

  it('a round with no answers at all saves zeroes, not NaN', async () => {
    mountGame()
    startRound()
    await endRoundEarly()
    const saved = saveScore.mock.calls[0][0]
    expect(saved).toMatchObject({ score: 0, correct: 0, wrong: 0, accuracy: 0 })
    expect(Number.isFinite(saved.accuracy)).toBe(true)
  })

  // ── 4. rounding, and the penalty floor ─────────────────────────────────────

  it('accuracy rounds the way it always did — 2 of 3 is 67%', async () => {
    // `Math.round(66.66…)`. A change to `Math.floor` here would move every
    // learner's accuracy by a point and shift the badge thresholds with it.
    mountGame()
    startRound()
    await answerTheSet([1, 2, 1])
    const saved = saveScore.mock.calls[0][0]
    expect(saved).toMatchObject({ correct: 2, wrong: 1, accuracy: 67 })
    // 10 + 10 − 2. `wrongPenalty(10)` is `max(2, floor(10/4))`.
    expect(saved.score).toBe(18)
  })

  it('the score floors at zero rather than going negative', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[0])
    advancePastReveal()
    fireEvent.click(options()[0])
    await endRoundEarly()
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 0, wrong: 2, accuracy: 0 })
  })

  it('timeSpent is whole seconds, rounded — measured, never scored', async () => {
    // Still recorded on the `scores` document; nothing ranks on it, and no
    // clock is derived from it. A learner who takes 90 seconds over three
    // questions records 90 seconds and loses nothing for it.
    mountGame()
    startRound()
    act(() => { vi.advanceTimersByTime(90_000) })
    await endRoundEarly()
    const { timeSpent } = saveScore.mock.calls[0][0]
    expect(Number.isInteger(timeSpent)).toBe(true)
    expect(timeSpent).toBe(90)
  })

  // ── 5. completion fires exactly once ───────────────────────────────────────

  it('finishing the set saves the round exactly once', async () => {
    // The reveal effect re-runs on every answer; only the one that walks off
    // the end of the set may finish, and `phase !== 'playing'` closes the door
    // behind it.
    mountGame()
    startRound()
    await answerTheSet([1, 2, 0])
    act(() => { vi.advanceTimersByTime(5000) })
    expect(saveScore).toHaveBeenCalledTimes(1)
  })

  it('ending early saves once, and nothing left running saves again', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[1])
    await endRoundEarly()
    act(() => { vi.advanceTimersByTime(600_000) })
    await flushFinish()
    expect(saveScore).toHaveBeenCalledTimes(1)
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 10, correct: 1 })
  })

  it('a fresh round starts from zero and saves its own numbers', async () => {
    // "Play again" goes from `done` straight back to `playing`. A reducer that
    // failed to reset would carry the first round's score into the second — and
    // into the leaderboard.
    mountGame()
    startRound()
    fireEvent.click(options()[1])
    await endRoundEarly()
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 10 })

    fireEvent.click(screen.getByRole('button', { name: /play again/i }))
    expect(scoreValue()).toBe('0')
    expect(wrongValue()).toBe('0')
    fireEvent.click(options()[0])
    await endRoundEarly()
    expect(saveScore).toHaveBeenCalledTimes(2)
    expect(saveScore.mock.calls[1][0]).toMatchObject({ score: 0, correct: 0, wrong: 1 })
  })

  // ── 6. a wrong answer waits; a right one does not ──────────────────────────

  it('a WRONG answer waits: the round never moves on by itself', async () => {
    // The regression. The 700ms beat used to follow every answer, so a learner
    // who got one wrong had under a second to find the green row. Ten minutes
    // of fake time later the same question is still up, the right answer is
    // named in words, and nothing has been saved.
    mountGame()
    startRound()
    fireEvent.click(options()[0])
    act(() => { vi.advanceTimersByTime(600_000) })
    expect(questionText()).toBe('6 x 7')
    expect(screen.getByText('Not quite')).toBeTruthy()
    expect(screen.getByText('Right answer: B. 42')).toBeTruthy()
    expect(moveOnButton().textContent).toBe('Next question')
    expect(saveScore).not.toHaveBeenCalled()
    // The verdict was scored when it was given, not when the learner moves on.
    expect(scoreValue()).toBe('0')
    expect(wrongValue()).toBe('1')
  })

  it('the learner moves on from a wrong answer, and the next question plays', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[0])
    fireEvent.click(moveOnButton())
    expect(questionText()).toBe('8 x 4')
    // The line belongs to the question it was about, and goes with it.
    expect(screen.queryByText('Not quite')).toBeNull()
    expect(moveOnButton()).toBeNull()
    // Moving on scored nothing more, and the guard released for this question.
    expect(wrongValue()).toBe('1')
    fireEvent.click(options()[2])
    expect(scoreValue()).toBe('10')
  })

  it('two taps on Next question inside one batch do not skip a question', async () => {
    // Same shape as the double-pick case above: both handlers run before React
    // commits. An unguarded `setQuestionNo(n => n + 1)` would apply twice and
    // the learner would never see question 2.
    mountGame()
    startRound()
    fireEvent.click(options()[0])
    const next = moveOnButton()
    act(() => {
      next.click()
      next.click()
    })
    expect(questionText()).toBe('8 x 4')
    expect(screen.getByText('Question 2 of 3')).toBeTruthy()
  })

  it('a RIGHT answer still moves on by itself after the beat, with no wait', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[1])
    expect(screen.queryByText('Not quite')).toBeNull()
    expect(moveOnButton()).toBeNull()
    act(() => { vi.advanceTimersByTime(699) })
    expect(questionText()).toBe('6 x 7')
    act(() => { vi.advanceTimersByTime(1) })
    expect(questionText()).toBe('8 x 4')
  })

  it('a wrong LAST answer ends from See my score, with the same saved round', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[1])
    act(() => { vi.advanceTimersByTime(700) })
    fireEvent.click(options()[2])
    act(() => { vi.advanceTimersByTime(700) })
    fireEvent.click(options()[2])
    act(() => { vi.advanceTimersByTime(600_000) })
    await flushFinish()
    // Still on the last question: the set does not end under a learner who is
    // reading what the answer was.
    expect(saveScore).not.toHaveBeenCalled()
    expect(screen.getByText('Right answer: A. 27')).toBeTruthy()
    expect(moveOnButton().textContent).toBe('See my score')
    fireEvent.click(moveOnButton())
    await flushFinish()
    expect(saveScore).toHaveBeenCalledTimes(1)
    // The numbers `the last answer of the set is counted` pins: 10 + 10 − 2.
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 18, correct: 2, wrong: 1 })
  })

  it('the A, B and C keys answer like a tap, once, and D does nothing with three options', () => {
    mountGame()
    startRound()
    fireEvent.keyDown(window, { key: 'd' })
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true })
    expect(scoreValue()).toBe('0')
    fireEvent.keyDown(window, { key: 'b' })
    fireEvent.keyDown(window, { key: 'a' })
    expect(scoreValue()).toBe('10')
    expect(wrongValue()).toBe('0')
  })

  it('a fresh round does not inherit the last round\'s wait', async () => {
    mountGame()
    startRound()
    fireEvent.click(options()[0])
    await endRoundEarly()
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 0, wrong: 1 })
    fireEvent.click(screen.getByRole('button', { name: /play again/i }))
    expect(screen.queryByText('Not quite')).toBeNull()
    expect(moveOnButton()).toBeNull()
    fireEvent.click(options()[1])
    expect(scoreValue()).toBe('10')
  })

  it('the round the leaderboard gets is the round the screen showed', async () => {
    // The end-to-end version of all of the above: whatever the score pill said
    // when the round ended is what reaches `scores`.
    mountGame()
    startRound()
    fireEvent.click(options()[1])
    advancePastReveal()
    fireEvent.click(options()[2])
    const onScreen = scoreValue()
    await endRoundEarly()
    expect(String(saveScore.mock.calls[0][0].score)).toBe(onScreen)
  })
})
