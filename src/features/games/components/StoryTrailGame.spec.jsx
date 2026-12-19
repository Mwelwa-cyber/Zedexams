/**
 * Behaviour tests for Story Trail, the reading game from the English papers:
 * the trail opens on its first text only; a stage is read first, then its
 * five questions are answered A to D with the right answer shown after a
 * miss; the first play of a stage is saved through the shared plumbing (so it
 * counts for the leaderboard) while a replay and the Second look round are
 * practice and save nothing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'learner-1', displayName: 'Chanda' }, userProfile: { grade: 7 } }),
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
import { numberedStages, optionLetter, plainText } from '../lib/storyTrailCore'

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
    expect(screen.getByText('Tip before you read')).toBeInTheDocument()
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

  it('the text can be opened again while answering', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    const toggle = screen.getByRole('button', { name: /Read the text again/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: /Hide the text/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('a first play is saved once, scores 20 × combo and opens the next stage', async () => {
    renderGame()
    playFirstStage()
    expect(screen.getByText('Stage 1 done!')).toBeInTheDocument()
    expect(screen.getByLabelText('3 of 3 stars')).toBeInTheDocument()
    await waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    // 20 + 40 + 60 + 80 + 100
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 300, correct: 5, wrong: 0 })
    const saved = JSON.parse(window.localStorage.getItem(`zx:story-trail:${GAME.id}`))
    expect(saved.completed).toBe(1)
    expect(saved.stars['1']).toBe(3)

    fireEvent.click(screen.getByRole('button', { name: /CONTINUE/ }))
    expect(screen.getByRole('button', { name: 'Stage 2, play now' })).toBeEnabled()
  })

  it('a replay and the Second look round are practice: stars only, nothing saved', async () => {
    renderGame()
    playFirstStage([false, true, true, true, true])
    expect(screen.getByText(/One question is saved for your Second look/)).toBeInTheDocument()
    await waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: /CONTINUE/ }))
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
    fireEvent.click(screen.getByRole('button', { name: /CONTINUE/ }))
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
    const saved = JSON.parse(window.localStorage.getItem(`zx:story-trail:${GAME.id}`))
    expect(saved.stars['1']).toBe(3)
    expect(saved.completed).toBe(1)
  })

  it('✕ leaves the questions for the trail without saving', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Stage 1, play now' }))
    fireEvent.click(screen.getByRole('button', { name: /I have read it/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    expect(screen.getByRole('button', { name: 'Stage 1, play now' })).toBeInTheDocument()
    expect(saveScore).not.toHaveBeenCalled()
  })
})
