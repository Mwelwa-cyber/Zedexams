/**
 * Behaviour tests for Story Trail, the reading game from the English papers:
 * the trail opens on its first text only; a stage is read first, then its
 * five questions are answered A to D with the right answer shown after a
 * miss; the first play of a stage is saved through the shared plumbing (so it
 * counts for the leaderboard) while a replay and the Second look round are
 * practice and save nothing. Leaving a first play after an answer has been
 * shown ends it, so it cannot be opened again as a fresh first play.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { handleBackPress } from '../../../shared/utils/backHandlerCore'

const auth = vi.hoisted(() => ({ currentUser: null }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: auth.currentUser, userProfile: { grade: 7 } }),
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

import StoryTrailGame from './StoryTrailGame'
import { saveScore, reportGameStart } from '../services/gamesService'
import { STORY_TRAIL_CHAPTERS, STORY_TRAIL_STAGES } from '../../../data/storyTrailPack'
import { numberedStages, optionLetter, plainText, proofLines } from '../lib/storyTrailCore'
import { stopName } from '../lib/storyTrailStopNames'

const GAME = { id: 'english_story_trail_g7', title: 'Story Trail', type: 'story_trail', grade: 7, subject: 'english' }
const STAGES = numberedStages(STORY_TRAIL_STAGES, STORY_TRAIL_CHAPTERS)
const FIRST = STAGES[0]

function renderGame() {
  return render(
    <MemoryRouter>
      <StoryTrailGame game={GAME} />
    </MemoryRouter>,
  )
}

const optionName = (q, i) => `${optionLetter(i)}. ${plainText(q.options[i])}`

/** Answer the question on screen: right, or with the first wrong option. */
function answer(q, right) {
  const i = right ? q.answer : (q.answer + 1) % q.options.length
  fireEvent.click(screen.getByRole('button', { name: optionName(q, i) }))
}

function next() {
  const button = screen.queryByRole('button', { name: 'Next question' }) || screen.getByRole('button', { name: 'See my stars' })
  fireEvent.click(button)
}

/** Read stage 1 and answer its five questions; `pattern` says which are right. */
function playFirstStage(pattern = [true, true, true, true, true]) {
  fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
  fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
  FIRST.questions.forEach((q, i) => {
    answer(q, pattern[i])
    next()
  })
}

beforeEach(() => {
  auth.currentUser = { uid: 'learner-1', displayName: 'Chanda' }
  window.localStorage.clear()
  vi.clearAllMocks()
})

describe('StoryTrailGame', () => {
  it('opens on the trail with only the first text playable', () => {
    renderGame()
    expect(screen.getByRole('heading', { name: 'Story Trail' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stage 1, play now' })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Stage 2, locked/ })).toBeDisabled()
    expect(screen.getByText(/Your first play of each stage counts for the leaderboard/)).toBeInTheDocument()
  })

  it('shows a study tip and the whole text before any question', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    expect(screen.getByText("Z's tip before you read")).toBeInTheDocument()
    expect(screen.getByText(FIRST.tip)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`${FIRST.source} ·`))).toBeInTheDocument()
    expect(document.querySelectorAll('.lhx-st-para')).toHaveLength(FIRST.paragraphs.length)
    // No question until the learner says they have read it.
    expect(screen.queryByText(/Question 1 of 5/)).toBeNull()
    expect(reportGameStart).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    expect(reportGameStart).toHaveBeenCalledWith(GAME)
    expect(screen.getByText(/Question 1 of 5/)).toBeInTheDocument()
    for (let i = 0; i < 4; i += 1) {
      expect(screen.getByRole('button', { name: optionName(FIRST.questions[0], i) })).toBeInTheDocument()
    }
  })

  it('a wrong answer shows the right one and waits; nothing moves on by itself', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    const q = FIRST.questions[0]
    answer(q, false)
    expect(screen.getByText('Not quite.')).toBeInTheDocument()
    expect(screen.getByText(`The right answer is ${optionLetter(q.answer)}. ${plainText(q.options[q.answer])}`)).toBeInTheDocument()
    expect(screen.getByText('This question is saved for your Second look.')).toBeInTheDocument()
    expect(screen.getByText('Right answer')).toBeInTheDocument()
    expect(screen.getByText('Your answer')).toBeInTheDocument()
    // Still on question 1 until the learner moves on.
    expect(screen.getByText(/Question 1 of 5/)).toBeInTheDocument()
    next()
    expect(screen.getByText(/Question 2 of 5/)).toBeInTheDocument()
  })

  it('after an answer, right or wrong, it shows the line from the text that proves it', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    const first = FIRST.questions[0]
    answer(first, true)
    const proof = proofLines(first)
    // Looked for in the proof block itself: the same words are also in the
    // text, where they are now marked in yellow.
    const quoted = () => [...document.querySelectorAll('.lhx-st-proof .lhx-st-proof-line')].map((n) => n.textContent)
    if (proof.length) {
      expect(screen.getByText('The text says')).toBeInTheDocument()
      expect(quoted()).toEqual(proof)
    } else {
      expect(screen.getByText(/comes from what you already know/)).toBeInTheDocument()
    }
    next()
    const second = FIRST.questions[1]
    answer(second, false)
    const proof2 = proofLines(second)
    if (proof2.length) expect(quoted()).toEqual(proof2)
    else expect(screen.getByText(/comes from what you already know/)).toBeInTheDocument()
  })

  it('a question the text does not answer says so instead of quoting a line', () => {
    // The first stage on the trail with a know-it-already question (no proof
    // line), opened by marking the stages before it cleared.
    const stage = STAGES.find((st) => st.questions.some((q) => !proofLines(q).length))
    expect(stage).toBeTruthy()
    window.localStorage.setItem(`zx:story-trail:${GAME.id}`, JSON.stringify({ completed: stage.number - 1 }))
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: `Stage ${stage.number}, play now` }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    const at = stage.questions.findIndex((q) => !proofLines(q).length)
    for (let i = 0; i < at; i += 1) { answer(stage.questions[i], true); next() }
    answer(stage.questions[at], true)
    expect(screen.getByText(/comes from what you already know/)).toBeInTheDocument()
    expect(screen.queryByText('The text says')).toBeNull()
  })

  it('the text can be opened again while answering', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    const toggle = screen.getByRole('button', { name: /Read the text again/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: /Hide the text/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('a first play is saved once, scores 20 per right answer and opens the next stage', async () => {
    renderGame()
    playFirstStage()
    expect(screen.getByText('Stage 1 done!')).toBeInTheDocument()
    expect(screen.getByLabelText('3 of 3 stars')).toBeInTheDocument()
    await waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    // 20 points for each of the five right answers, no streak multiplier.
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 100, correct: 5, wrong: 0 })
    const saved = JSON.parse(window.localStorage.getItem(`zx:story-trail:${GAME.id}:learner:learner-1`))
    expect(saved.completed).toBe(1)
    expect(saved.stars['1']).toBe(3)

    fireEvent.click(screen.getByRole('button', { name: 'Back to the map' }))
    expect(screen.getByRole('button', { name: 'Stage 2, play now' })).toBeEnabled()
  })

  it('two learners on one phone each have their own trail', () => {
    const first = renderGame()
    playFirstStage()
    first.unmount()
    auth.currentUser = { uid: 'learner-2', displayName: 'Mutale' }
    renderGame()
    expect(screen.getByRole('button', { name: 'Stage 1, play now' })).toBeEnabled()
  })

  it('a replay and the Second look round are practice: stars only, nothing saved', async () => {
    renderGame()
    playFirstStage([false, true, true, true, true])
    expect(screen.getByText(/One question is saved for your Second look/)).toBeInTheDocument()
    await waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: 'Back to the map' }))
    vi.clearAllMocks()

    // Second look: the one missed question, with its text.
    fireEvent.click(screen.getByRole('button', { name: 'Second look: 1 question to try again' }))
    expect(screen.getByText('SECOND LOOK')).toBeInTheDocument()
    expect(screen.getByText(`From ${FIRST.source}`)).toBeInTheDocument()
    answer(FIRST.questions[0], true)
    next()
    expect(screen.getByText('Second look done!')).toBeInTheDocument()
    expect(screen.getByText(/Your Second look list is clear/)).toBeInTheDocument()
    expect(screen.getByText(/Practice round: this one is for stars/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the map' }))
    expect(screen.queryByRole('button', { name: /Second look:/ })).toBeNull()

    // Replay stage 1: the read screen says it is practice, and nothing is saved.
    fireEvent.click(screen.getByRole('button', { name: /Stage 1, cleared with 2 of 3 stars/ }))
    expect(screen.getByText(/Practice round: this one is for stars/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    FIRST.questions.forEach((q) => { answer(q, true); next() })
    expect(screen.getByText('Stage 1 done!')).toBeInTheDocument()
    expect(screen.getByText('+0')).toBeInTheDocument()
    expect(saveScore).not.toHaveBeenCalled()
    expect(reportGameStart).not.toHaveBeenCalled()
    const saved = JSON.parse(window.localStorage.getItem(`zx:story-trail:${GAME.id}:learner:learner-1`))
    expect(saved.stars['1']).toBe(3)
    expect(saved.completed).toBe(1)
  })

  it('✕ before any answer leaves the questions for the trail without saving', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Stage 1, play now' })).toBeInTheDocument()
    expect(saveScore).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(`zx:story-trail:${GAME.id}:learner:learner-1`)).toBeNull()
  })

  it('going back from the text, before any question, keeps the first play', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to the trail' }))
    expect(screen.getByRole('button', { name: 'Stage 1, play now' })).toBeInTheDocument()
    expect(saveScore).not.toHaveBeenCalled()
  })

  it('the phone\'s Back goes to the trail, from the text and from the questions', () => {
    renderGame()
    const back = () => { let taken; act(() => { taken = handleBackPress() }); return taken }
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    expect(back()).toBe(true)
    expect(screen.getByRole('button', { name: 'Stage 1, play now' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    expect(back()).toBe(true)
    expect(screen.getByRole('button', { name: 'Stage 1, play now' })).toBeInTheDocument()
    // On the trail itself Back is not the game's to take.
    expect(back()).toBe(false)
  })

  it('✕ after an answer asks first; Keep answering goes back to the question', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    answer(FIRST.questions[0], false)
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    expect(screen.getByRole('alertdialog', { name: 'Leave this stage?' })).toBeInTheDocument()
    expect(screen.getByText(/this stage's points end here/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep answering' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByText(/Question 1 of 5/)).toBeInTheDocument()
    expect(saveScore).not.toHaveBeenCalled()
  })

  it('leaving a first play after answering ends the stage: saved once, and the next go is practice', async () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    answer(FIRST.questions[0], true)
    next()
    answer(FIRST.questions[1], false)
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave the stage' }))

    expect(screen.getByText('Stage 1 ended')).toBeInTheDocument()
    expect(screen.getByText(/You answered 2 of 5 questions and got 1 right first time/)).toBeInTheDocument()
    // One right of the whole five is one star.
    expect(screen.getByLabelText('1 of 3 stars')).toBeInTheDocument()
    await waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 20, correct: 1, wrong: 1 })
    const saved = JSON.parse(window.localStorage.getItem(`zx:story-trail:${GAME.id}:learner:learner-1`))
    expect(saved.completed).toBe(1)
    expect(saved.stars['1']).toBe(1)
    expect(saved.missed).toEqual([`${FIRST.id}#1`])

    // Opening stage 1 again is a replay: practice, stars only, nothing saved.
    fireEvent.click(screen.getByRole('button', { name: 'Back to the map' }))
    vi.clearAllMocks()
    fireEvent.click(screen.getByRole('button', { name: /Stage 1, cleared with 1 of 3 stars/ }))
    expect(screen.getByText(/Practice round: this one is for stars/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    FIRST.questions.forEach((q) => { answer(q, true); next() })
    expect(saveScore).not.toHaveBeenCalled()
  })

  it('leaving a replay after answering asks nothing and saves nothing', () => {
    renderGame()
    playFirstStage()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the map' }))
    vi.clearAllMocks()
    fireEvent.click(screen.getByRole('button', { name: /Stage 1, cleared with 3 of 3 stars/ }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    answer(FIRST.questions[0], false)
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('button', { name: /Stage 1, cleared with 3 of 3 stars/ })).toBeInTheDocument()
    expect(saveScore).not.toHaveBeenCalled()
  })

  it('names each stop: on the trail, beside Next up and above the text', () => {
    renderGame()
    expect(screen.getByRole('region', { name: 'Stages in this chapter' })).toHaveTextContent(stopName(FIRST.id))
    expect(screen.getByRole('region', { name: 'Next up' })).toHaveTextContent(`Stage 1: ${stopName(FIRST.id)}`)
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    expect(screen.getByRole('heading', { level: 3, name: stopName(FIRST.id) })).toBeInTheDocument()
  })

  it('shows the words that prove the answer in yellow, only once the question is answered', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    const yellow = () => [...document.querySelectorAll('.lhx-st-text .lhx-st-hl')].map((n) => n.textContent).join('')
    expect(yellow()).toBe('')
    answer(FIRST.questions[0], false)
    expect(yellow()).toBe(proofLines(FIRST.questions[0])[0])
    next()
    // The next question starts clean: its proof is not shown before its answer.
    expect(yellow()).toBe('')
  })

  it('the end screen lists what was saved, says the star rule and can open the next stage', () => {
    renderGame()
    playFirstStage([false, true, true, true, true])
    expect(screen.getByText('Saved for your Second look stop')).toBeInTheDocument()
    expect(screen.getByText(plainText(FIRST.questions[0].question))).toBeInTheDocument()
    expect(screen.getByText('All 5 right first time gets 3 stars.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next stage' }))
    // Stage 2's read screen, as a first play.
    expect(screen.getByText(new RegExp(`${STAGES[1].source} ·`))).toBeInTheDocument()
    expect(screen.queryByText(/Practice round: this one is for stars/)).toBeNull()
  })

  it('Play again on the end screen is a practice replay of the same stage', () => {
    renderGame()
    playFirstStage()
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }))
    expect(screen.getByText(new RegExp(`${FIRST.source} ·`))).toBeInTheDocument()
    expect(screen.getByText(/Practice round: this one is for stars/)).toBeInTheDocument()
  })
})
