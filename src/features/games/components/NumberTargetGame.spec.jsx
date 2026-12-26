/**
 * Behaviour tests for the prototype-v3 Number Path engine (learner
 * redesign step 4): the level path gates entry to the current level,
 * the tap-to-sum round scores 20 × combo through the pure core,
 * hitting the level's fixed set of targets ends the round into the win
 * screen, and the finished round flows through the KEPT backend
 * plumbing (saveScore via useGameFinish) with the path progress
 * persisted per game id in localStorage.
 *
 * Stars follow how cleanly the level was played (targets hit without
 * going over), and a cleared level can be played again from the path.
 * Both were broken: every finished level showed three stars because the
 * lowest possible finishing score already cleared the star threshold,
 * and a cleared node had no click handler at all.
 *
 * There is no countdown (PROMPT 7b). The level used to end after
 * 55 − 2·level seconds, which is difficulty by stopwatch: the top of
 * the path was harder because a child had less time to think, not
 * because the sums were harder. The "no clock" test pins the removal.
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { handleBackPress } from '../../../shared/utils/backHandlerCore'

const auth = vi.hoisted(() => ({ currentUser: { uid: 'learner-1', displayName: 'Chanda' } }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => auth,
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

import NumberTargetGame from './NumberTargetGame'
import { saveScore, reportGameStart } from '../services/gamesService'
import { getTodaysChallenge, recordDailyPlay } from '../../../utils/dailyChallengeService'
import { LEVEL_TARGETS } from '../lib/numberPathCore'

const GAME = { id: 'math_number_target_g4', title: 'Number Path', type: 'number_target', grade: 4, subject: 'mathematics' }
// The device's original record (signed out), and learner-1's own record.
const DEVICE_KEY = 'zx:number-path:math_number_target_g4'
const MY_KEY = `${DEVICE_KEY}:learner:learner-1`

function renderGame() {
  return render(
    <MemoryRouter>
      <NumberTargetGame game={GAME} />
    </MemoryRouter>,
  )
}

/**
 * Tap a level on the path, then Start on its sheet. The node and the sheet's
 * button can share a name ("Start level 1"), so the second tap is found
 * inside the sheet.
 */
function startLevel(nodeName, level = 1) {
  fireEvent.click(screen.getByRole('button', { name: nodeName }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: `Start level ${level}` }))
}

/**
 * Solve whatever target is currently on the board.
 *
 * The target is by construction a sum of board tiles, but ANY subset that
 * sums to it scores — so find one by brute force over the 16 tiles. Tiles
 * are all positive and clicked in index order, so no partial sum can
 * overshoot on the way, which would bust the selection.
 */
function solveCurrentTarget() {
  const target = Number(document.querySelector('.lhx-nt-goal-num').textContent)
  const tiles = [...document.querySelectorAll('.lhx-nt-tile')].map((el) => Number(el.textContent))
  let solution = null
  for (let mask = 1; mask < 1 << 16 && !solution; mask++) {
    let sum = 0
    for (let i = 0; i < 16; i++) if (mask & (1 << i)) sum += tiles[i]
    if (sum === target) {
      solution = []
      for (let i = 0; i < 16; i++) if (mask & (1 << i)) solution.push(i)
    }
  }
  expect(solution).not.toBeNull()
  const tileEls = document.querySelectorAll('.lhx-nt-tile')
  for (const i of solution) fireEvent.click(tileEls[i])
}

/**
 * Go over the current target once. Tiles are added in index order, holding
 * back any tile that would land exactly on the target (that would be a
 * match, not a slip) and coming back to it once the total has moved.
 */
function overshootCurrentTarget() {
  const target = Number(document.querySelector('.lhx-nt-goal-num').textContent)
  let waiting = [...document.querySelectorAll('.lhx-nt-tile')]
  let sum = 0
  for (let pass = 0; pass < 2; pass += 1) {
    const heldBack = []
    for (const el of waiting) {
      const n = Number(el.textContent)
      if (sum + n === target) { heldBack.push(el); continue }
      fireEvent.click(el)
      sum += n
      if (sum > target) return
    }
    waiting = heldBack
  }
  throw new Error('could not go over the target with the tiles on the board')
}

/** Play the level on screen to its win screen, going over on the first `slips` targets. */
async function playLevel({ slips = 0 } = {}) {
  for (let hit = 0; hit < LEVEL_TARGETS; hit += 1) {
    if (hit < slips) {
      overshootCurrentTarget()
      // The busted selection clears 250ms later.
      await act(async () => { vi.advanceTimersByTime(300) })
    }
    solveCurrentTarget()
    await act(async () => { vi.advanceTimersByTime(350) })
  }
}

beforeEach(() => {
  window.localStorage.clear()
  vi.clearAllMocks()
  auth.currentUser = { uid: 'learner-1', displayName: 'Chanda' }
})

// The end screen's points line (WinScreen in protoGameChrome).
const winPoints = () => document.querySelector('.lhx-win-points')

describe('NumberTargetGame', () => {
  it('opens on the level path with only level 1 playable', () => {
    renderGame()
    expect(screen.getByText('LEVELS DONE')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start level 1' })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Level 2 locked/ })).toBeDisabled()
    expect(screen.getByText('START ▸')).toBeInTheDocument()
  })

  it('starting the current level opens the tap-to-sum board and reports the start', () => {
    renderGame()
    startLevel('Start level 1')
    expect(reportGameStart).toHaveBeenCalledWith(GAME)
    expect(screen.getByText('MAKE THIS NUMBER')).toBeInTheDocument()
    // 16 tiles + the ✕ control.
    expect(document.querySelectorAll('.lhx-nt-tile')).toHaveLength(16)
    expect(screen.getByText('Target 1 of 8')).toBeInTheDocument()
    expect(screen.getByText('your best: 0')).toBeInTheDocument()
  })

  it('the phone\'s Back leaves the round for the path, not the game', () => {
    renderGame()
    startLevel('Start level 1')
    act(() => { expect(handleBackPress()).toBe(true) })
    expect(screen.getByText('LEVELS DONE')).toBeInTheDocument()
    expect(handleBackPress()).toBe(false)
  })

  it('✕ leaves the round back to the path without saving anything', () => {
    renderGame()
    startLevel('Start level 1')
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    expect(screen.getByText('LEVELS DONE')).toBeInTheDocument()
    expect(saveScore).not.toHaveBeenCalled()
  })

  it('a quick tap while a right answer is still showing is not judged as going over', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      startLevel('Start level 1')
      for (let hit = 0; hit < LEVEL_TARGETS; hit += 1) {
        solveCurrentTarget()
        // The learner is already reaching for the next number.
        const spare = [...document.querySelectorAll('.lhx-nt-tile')].find((el) => !el.className.includes('is-'))
        if (spare) fireEvent.click(spare)
        await act(async () => { vi.advanceTimersByTime(350) })
      }
      await act(async () => { vi.advanceTimersByTime(700) })
      expect(saveScore).toHaveBeenCalledTimes(1)
      expect(saveScore.mock.calls[0][0]).toMatchObject({ correct: LEVEL_TARGETS, wrong: 0 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('a tap on a level opens its start sheet, and nothing starts until Start', () => {
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Start level 1' }))
    const sheet = screen.getByRole('dialog', { name: 'Level 1' })
    // What the level is, how to play it, how the stars work and a tip from Z.
    expect(within(sheet).getByRole('heading', { level: 2 }).textContent).toBe('Level 1')
    expect(within(sheet).getByText('8 numbers to make · About 3 min')).toBeInTheDocument()
    expect(within(sheet).getByText('How to play')).toBeInTheDocument()
    expect(within(sheet).getAllByRole('listitem').slice(0, 3).map((li) => li.textContent)).toEqual([
      'Look at the number to make.',
      'Tap tiles that add up to it.',
      'Do not go over. Tap Clear to put your tiles back.',
    ])
    const rules = within(sheet).getByRole('list', { name: 'How the stars work' })
    expect(within(rules).getByText('All 8 numbers without going over')).toBeInTheDocument()
    expect(within(rules).getByText('6 or 7 without going over')).toBeInTheDocument()
    expect(within(rules).getByText('Finish the level')).toBeInTheDocument()
    expect(within(sheet).getByText('Tip from Z')).toBeInTheDocument()
    // A first play: the sheet says it counts.
    expect(within(sheet).getByText(/Your first play of each level counts for the leaderboard/)).toBeInTheDocument()
    // Opening the sheet is not starting: no board, and no start reported.
    expect(document.querySelectorAll('.lhx-nt-tile')).toHaveLength(0)
    expect(reportGameStart).not.toHaveBeenCalled()
    // "Back to the map" closes it and still starts nothing.
    fireEvent.click(within(sheet).getByRole('button', { name: 'Back to the map' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(reportGameStart).not.toHaveBeenCalled()
    // Start is what begins the level.
    startLevel('Start level 1')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelectorAll('.lhx-nt-tile')).toHaveLength(16)
    expect(reportGameStart).toHaveBeenCalledTimes(1)
  })

  it('the path has a key and one big button that starts the next level', () => {
    renderGame()
    const key = screen.getByRole('list', { name: 'Key' })
    expect(within(key).getByText('Done')).toBeInTheDocument()
    expect(within(key).getByText('Next')).toBeInTheDocument()
    expect(within(key).getByText('Locked')).toBeInTheDocument()
    expect(screen.getByText('0 of 8')).toBeInTheDocument()
    expect(screen.getByText('⭐ 0 of 24')).toBeInTheDocument()
    // The big button opens the same start sheet a tap on the level does.
    fireEvent.click(screen.getByRole('button', { name: /^Play level 1/ }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Level 1' })).getByRole('button', { name: 'Start level 1' }))
    expect(reportGameStart).toHaveBeenCalledWith(GAME)
    expect(screen.getByText('Target 1 of 8')).toBeInTheDocument()
  })

  it('shows the sum as it is built with what is still missing, and Clear puts the tiles back without a slip', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      startLevel('Start level 1')
      const target = Number(document.querySelector('.lhx-nt-goal-num').textContent)
      const sumLine = () => document.querySelector('.lhx-nt-sum')
      expect(sumLine().textContent).toBe(`Tap tiles to make ${target}`)
      expect(screen.getByText('Hit targets in a row to score more.')).toBeInTheDocument()
      const clear = screen.getByRole('button', { name: 'Clear' })
      expect(clear).toBeDisabled()

      // The target is a sum of at least three tiles, so some pair of tiles
      // stays under it.
      const tileEls = [...document.querySelectorAll('.lhx-nt-tile')]
      const nums = tileEls.map((el) => Number(el.textContent))
      let pair = null
      for (let i = 0; i < nums.length && !pair; i += 1) {
        for (let j = i + 1; j < nums.length && !pair; j += 1) {
          if (nums[i] + nums[j] < target) pair = [i, j]
        }
      }
      expect(pair).not.toBeNull()
      const [a, b] = pair

      fireEvent.click(tileEls[a])
      expect(sumLine().querySelector('.lhx-nt-sum-eq').textContent).toBe(`Your total: ${nums[a]}`)
      expect(sumLine().querySelector('.lhx-nt-sum-left').textContent).toBe(`${target - nums[a]} to go`)
      fireEvent.click(tileEls[b])
      expect(sumLine().querySelector('.lhx-nt-sum-eq').textContent).toBe(`${nums[a]} + ${nums[b]} = ${nums[a] + nums[b]}`)
      expect(sumLine().querySelector('.lhx-nt-sum-left').textContent).toBe(`${target - nums[a] - nums[b]} to go`)

      expect(clear).toBeEnabled()
      fireEvent.click(clear)
      expect(sumLine().textContent).toBe(`Tap tiles to make ${target}`)
      expect(document.querySelectorAll('.lhx-nt-tile.is-sel')).toHaveLength(0)
      expect(clear).toBeDisabled()

      // Clearing is not going over: the level can still be a clean run.
      solveCurrentTarget()
      await act(async () => { vi.advanceTimersByTime(350) })
      expect(screen.getByText('1 in a row. Your next match scores 40 points.')).toBeInTheDocument()
      for (let hit = 1; hit < LEVEL_TARGETS; hit += 1) {
        solveCurrentTarget()
        await act(async () => { vi.advanceTimersByTime(350) })
      }
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      })
      expect(screen.getByRole('button', { name: 'Level 1 done, 3 of 3 stars. Play again' })).toBeEnabled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('going over says by how much before the tiles go back', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      startLevel('Start level 1')
      overshootCurrentTarget()
      expect(document.querySelector('.lhx-nt-sum-left.is-over').textContent).toMatch(/^\d+ too many$/)
      await act(async () => { vi.advanceTimersByTime(300) })
      expect(document.querySelector('.lhx-nt-sum-left')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('no clock ever ends the level — a learner can stare at one board indefinitely', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      startLevel('Start level 1')
      // Ten minutes of arithmetic. Level 1 used to run 53 seconds, so this
      // round ended nine minutes ago; now nothing at all has happened.
      await act(async () => { vi.advanceTimersByTime(600_000) })
      expect(screen.queryByText('Level 1 complete!')).not.toBeInTheDocument()
      expect(saveScore).not.toHaveBeenCalled()
      // And the sum worked out after all that thinking still scores.
      solveCurrentTarget()
      expect(screen.getByText('⭐ 20')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('hitting the level\'s targets scores 20 × combo, lands on the win screen and saves through the kept backend', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      startLevel('Start level 1')

      solveCurrentTarget()
      expect(screen.getByText('⭐ 20')).toBeInTheDocument()
      expect(screen.getByText('Nice! +20')).toBeInTheDocument()

      // The rest of the level's fixed set — each match replaces its tiles and
      // draws a fresh target 320ms later.
      for (let hit = 1; hit < LEVEL_TARGETS; hit += 1) {
        await act(async () => { vi.advanceTimersByTime(350) })
        solveCurrentTarget()
      }
      await act(async () => { vi.advanceTimersByTime(350) })

      expect(screen.getByText('Level 1 complete!')).toBeInTheDocument()
      // 20 × combo, combo climbing 1…8 across the set. A first play's points
      // ARE its score, so the end screen shows the one figure.
      expect(within(winPoints()).getByText('+720')).toBeInTheDocument()
      expect(within(winPoints()).queryByText('720')).not.toBeInTheDocument()
      // A first play is not a practice round, and must not be labelled one.
      expect(screen.queryByText(/Practice round/)).not.toBeInTheDocument()
      expect(saveScore).toHaveBeenCalledTimes(1)
      expect(saveScore.mock.calls[0][0]).toMatchObject({
        game: GAME, score: 720, correct: LEVEL_TARGETS, wrong: 0,
      })
      // timeSpent is MEASURED now, where it used to be the level's countdown
      // length. The clock stopped when the round ended — 320ms into the last
      // match's replace beat, not at the end of it. Nothing scores on it.
      const endedAtMs = (LEVEL_TARGETS - 1) * 350 + 320
      expect(saveScore.mock.calls[0][0].timeSpent).toBe(Math.round(endedAtMs / 1000))

      // Continue returns to the path with level 1 cleared and 2 unlocked…
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      })
      // A clean run: all 8 targets hit without going over is three stars.
      expect(screen.getByRole('button', { name: 'Level 1 done, 3 of 3 stars. Play again' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Start level 2' })).toBeEnabled()
      // …and the progress survived into localStorage under the game id, in
      // this learner's own record, with level 1 marked as saved.
      const stored = JSON.parse(window.localStorage.getItem(MY_KEY))
      expect(stored.completed).toBe(1)
      expect(stored.best).toBe(720)
      expect(stored.stars).toEqual({ 1: 3 })
      await vi.waitFor(() => expect(JSON.parse(window.localStorage.getItem(MY_KEY)).claimed).toEqual([1]))
    } finally {
      vi.useRealTimers()
    }
  })

  it('a finished level does not always earn three stars — going over costs stars', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      startLevel('Start level 1')
      await playLevel({ slips: 3 })

      expect(screen.getByText('Level 1 complete!')).toBeInTheDocument()
      expect(screen.getByLabelText('1 of 3 stars')).toBeInTheDocument()
      expect(screen.getByText(/Hit all 8 targets without going over the number to earn 3 stars\./)).toBeInTheDocument()
      expect(saveScore.mock.calls[0][0]).toMatchObject({ correct: LEVEL_TARGETS, wrong: 3 })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      })
      expect(screen.getByRole('button', { name: 'Level 1 done, 1 of 3 stars. Play again' })).toBeInTheDocument()
      expect(screen.getByText('⭐ 1 of 24')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('one or two slips still earn two stars', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      startLevel('Start level 1')
      await playLevel({ slips: 2 })
      expect(screen.getByLabelText('2 of 3 stars')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a cleared level can be played again, and a cleaner replay raises its stars without moving the path', async () => {
    vi.useFakeTimers()
    try {
      renderGame()
      startLevel('Start level 1')
      await playLevel({ slips: 3 })
      expect(saveScore).toHaveBeenCalledTimes(1)
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      })

      // The cleared node is a real way back into the level.
      startLevel('Level 1 done, 1 of 3 stars. Play again')
      expect(screen.getByText('MAKE THIS NUMBER')).toBeInTheDocument()
      await playLevel()

      expect(screen.getByText('Level 1 complete!')).toBeInTheDocument()
      expect(screen.getByLabelText('3 of 3 stars')).toBeInTheDocument()
      // Level 2 was unlocked by the first run; the replay must not claim it.
      expect(screen.queryByText(/unlocked/)).not.toBeInTheDocument()
      expect(screen.getByText(/Your best for Level 1 is 3 of 3 stars\./)).toBeInTheDocument()

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      })
      expect(screen.getByRole('button', { name: 'Level 1 done, 3 of 3 stars. Play again' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Start level 2' })).toBeEnabled()
      expect(screen.getByRole('button', { name: /Level 3 locked/ })).toBeDisabled()
      const stored = JSON.parse(window.localStorage.getItem(MY_KEY))
      expect(stored.completed).toBe(1)
      expect(stored.stars).toEqual({ 1: 3 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('the path tells the learner, before any tap, that only a first play counts for the leaderboard', () => {
    renderGame()
    expect(screen.getByText(
      'Your first play of each level counts for the leaderboard. Play a level again to win more stars.',
    )).toBeInTheDocument()
  })

  it('a replay is practice: it is not saved, so it adds no leaderboard points, and the win screen says so', async () => {
    vi.useFakeTimers()
    try {
      window.localStorage.setItem(
        MY_KEY,
        JSON.stringify({ completed: 1, best: 720, stars: { 1: 2 }, claimed: [1] }),
      )
      renderGame()
      startLevel('Level 1 done, 2 of 3 stars. Play again')
      // Every saved round adds its points to the weekly board, so a replay
      // must reach neither the save nor the start that pairs with it.
      expect(reportGameStart).not.toHaveBeenCalled()
      await playLevel()

      expect(screen.getByText('Level 1 complete!')).toBeInTheDocument()
      expect(saveScore).not.toHaveBeenCalled()
      expect(screen.getByText(
        'Practice round: this one is for stars. Leaderboard points come from your first play of a level.',
      )).toBeInTheDocument()
      // The round's own score still shows; the points line promises nothing.
      expect(within(winPoints()).getByText('720')).toBeInTheDocument()
      expect(within(winPoints()).getByText('+0')).toBeInTheDocument()

      // The first play of the NEXT level is saved as before.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      })
      expect(screen.getByRole('button', { name: 'Level 1 done, 3 of 3 stars. Play again' })).toBeInTheDocument()
      startLevel('Start level 2', 2)
      expect(reportGameStart).toHaveBeenCalledTimes(1)
      await playLevel()
      expect(screen.getByText('Level 2 complete!')).toBeInTheDocument()
      expect(saveScore).toHaveBeenCalledTimes(1)
      expect(screen.queryByText(/Practice round/)).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a weaker replay keeps the stars already earned', async () => {
    vi.useFakeTimers()
    try {
      window.localStorage.setItem(
        MY_KEY,
        JSON.stringify({ completed: 2, best: 720, stars: { 1: 3, 2: 2 }, claimed: [1, 2] }),
      )
      renderGame()
      startLevel('Level 1 done, 3 of 3 stars. Play again')
      await playLevel({ slips: 4 })
      expect(screen.getByLabelText('1 of 3 stars')).toBeInTheDocument()
      expect(screen.getByText(/Your best for Level 1 is 3 of 3 stars\./)).toBeInTheDocument()
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      })
      expect(screen.getByRole('button', { name: 'Level 1 done, 3 of 3 stars. Play again' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Level 2 done, 2 of 3 stars. Play again' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Start level 3' })).toBeEnabled()
    } finally {
      vi.useRealTimers()
    }
  })
  /* ── A level's points count once they are SAVED, for this learner ── */

  it('(a) a first play whose save failed still counts next time', async () => {
    vi.useFakeTimers()
    try {
      saveScore.mockResolvedValueOnce({ ok: false, reason: 'unavailable' })
      renderGame()
      startLevel('Start level 1')
      await playLevel()
      await vi.waitFor(() => expect(screen.getByText('Score not saved. Check your connection and play again.')).toBeInTheDocument())
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      })
      // Cleared — level 2 is open — but not paid.
      expect(screen.getByRole('button', { name: 'Start level 2' })).toBeEnabled()
      expect(JSON.parse(window.localStorage.getItem(MY_KEY)).claimed).toEqual([])

      startLevel('Level 1 done, 3 of 3 stars. Play again')
      expect(reportGameStart).toHaveBeenCalledTimes(2)
      await playLevel()
      expect(saveScore).toHaveBeenCalledTimes(2)
      expect(screen.queryByText(/Practice round/)).not.toBeInTheDocument()
      expect(within(winPoints()).getByText('+720')).toBeInTheDocument()
      await vi.waitFor(() => expect(JSON.parse(window.localStorage.getItem(MY_KEY)).claimed).toEqual([1]))
    } finally {
      vi.useRealTimers()
    }
  })

  it('(b) levels played signed out keep their stars after sign-in and still count once', async () => {
    vi.useFakeTimers()
    try {
      auth.currentUser = null
      saveScore.mockResolvedValueOnce({ ok: false, skipped: true, reason: 'not_signed_in' })
      const { rerender } = renderGame()
      startLevel('Start level 1')
      await playLevel()
      await act(async () => {})
      expect(screen.getByText(/Sign in and your next scores will be kept/)).toBeInTheDocument()
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      })
      expect(JSON.parse(window.localStorage.getItem(DEVICE_KEY)).completed).toBe(1)

      // The learner signs in without leaving the game.
      auth.currentUser = { uid: 'learner-1', displayName: 'Chanda' }
      await act(async () => {
        rerender(<MemoryRouter><NumberTargetGame game={GAME} /></MemoryRouter>)
      })
      // Their stars came with them…
      startLevel('Level 1 done, 3 of 3 stars. Play again')
      // …and the level was never saved, so this play counts.
      await playLevel()
      expect(saveScore).toHaveBeenCalledTimes(2)
      expect(screen.queryByText(/Practice round/)).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('(c) on a shared phone, another learner\'s levels are not this learner\'s replays', async () => {
    vi.useFakeTimers()
    try {
      // Learner 2 took over the device's old record and saved three levels.
      window.localStorage.setItem(DEVICE_KEY, JSON.stringify({ completed: 3, best: 900, stars: { 1: 3, 2: 3, 3: 3 } }))
      window.localStorage.setItem(`${DEVICE_KEY}:moved-to`, JSON.stringify('learner-2'))
      window.localStorage.setItem(`${DEVICE_KEY}:learner:learner-2`, JSON.stringify({ completed: 3, best: 900, stars: { 1: 3, 2: 3, 3: 3 }, claimed: [1, 2, 3] }))

      renderGame()
      expect(screen.getByRole('button', { name: 'Start level 1' })).toBeEnabled()
      expect(screen.getByRole('button', { name: /Level 2 locked/ })).toBeDisabled()
      startLevel('Start level 1')
      await playLevel()
      expect(saveScore).toHaveBeenCalledTimes(1)
      expect(screen.queryByText(/Practice round/)).not.toBeInTheDocument()
      // Learner 2's record is untouched.
      expect(JSON.parse(window.localStorage.getItem(`${DEVICE_KEY}:learner:learner-2`)).claimed).toEqual([1, 2, 3])
    } finally {
      vi.useRealTimers()
    }
  })

  it('(d) a practice replay still completes today\'s daily challenge, without saving a score', async () => {
    vi.useFakeTimers()
    try {
      getTodaysChallenge.mockResolvedValueOnce({ game: GAME })
      recordDailyPlay.mockResolvedValueOnce({ isDaily: true, bumped: true, streak: 4, longestStreak: 4 })
      window.localStorage.setItem(MY_KEY, JSON.stringify({ completed: 8, best: 900, stars: { 1: 3 }, claimed: [1, 2, 3, 4, 5, 6, 7, 8] }))
      renderGame()
      startLevel('Level 1 done, 3 of 3 stars. Play again')
      await playLevel()
      await vi.waitFor(() => expect(recordDailyPlay).toHaveBeenCalledWith({ gameId: GAME.id, dailyGameId: GAME.id }))
      expect(saveScore).not.toHaveBeenCalled()
      await vi.waitFor(() => expect(screen.getByText(/Practice round: this one is for stars\..*Daily challenge done\. Challenge days in a row: 4/)).toBeInTheDocument())
    } finally {
      vi.useRealTimers()
    }
  })
})

/*
 * PAINT, NOT MARKUP (the 2026-12-20 size check, on the live site). Both of
 * these were invisible to every rendering test above: the markup was right
 * and the boxes were wrong, and jsdom has no boxes. So the stylesheet rules
 * themselves are what is asserted, from the numbers they are built from.
 */
describe('Number Path sizes', () => {
  const css = readFileSync('src/features/games/gamesProto.css', 'utf8')
  const rule = (selector) => {
    const at = css.indexOf(`\n${selector} {`)
    return at < 0 ? '' : css.slice(at, css.indexOf('}', at))
  }
  const px = (text, re) => Number(re.exec(text)?.[1])

  it('stands the START bubble above the level node, not across its number', () => {
    // The bubble is anchored at the node's CENTRE. It used to be lifted by
    // 130% of its own ~30px height (39px), and the node's top edge is 34px
    // up: "START ▸" was printed across the "1" it points at.
    const node = rule('.lhx-node')
    const ring = rule('.lhx-node.is-current::before')
    const bubble = rule('.lhx-start-bubble')
    const radius = px(node, /height: (\d+)px/) / 2
    const pulse = px(ring, /inset: -(\d+)px/)
    const lift = px(bubble, /transform: translate\(-50%, calc\(-100% - (\d+)px\)\)/)
    expect(radius).toBe(34)
    expect(pulse).toBe(9)
    // Its whole height, plus at least the node's radius and its pulse ring.
    expect(lift).toBeGreaterThanOrEqual(radius + pulse)
    expect(bubble).not.toMatch(/-130%/)
  })

  it('leaves room above the first node for that bubble', () => {
    // The first node's centre is 60px down the path. The bubble's ~30px box
    // ends `lift` above that, and bobs 6px.
    const lift = px(rule('.lhx-start-bubble'), /calc\(-100% - (\d+)px\)/)
    const room = px(rule('.lhx-path-wrap'), /margin-top: (\d+)px/)
    expect(60 - lift - 30 - 6 + room).toBeGreaterThanOrEqual(0)
  })

  it('keeps the start sheet\u2019s Start button on screen while the rest scrolls', () => {
    // At 320 by 640 the button sat below the sheet's edge, with nothing to say
    // there was more. It sticks to the bottom, on the sheet's own colour.
    const sheet = readFileSync('src/features/games/components/spelling.css', 'utf8')
    const go = /\.lhx \.lhx-sp-go \{([^}]*)\}/.exec(sheet)?.[1] || ''
    expect(go).toMatch(/position: sticky; bottom: -\d+px;/)
    expect(go).toMatch(/background: var\(--lhx-card\);/)
    // The offset is the padding under the pop-up's body.
    const popup = readFileSync('src/shared/styles/learnerSheet.css', 'utf8')
    expect(px(go, /bottom: -(\d+)px/)).toBe(px(popup, /\.lhx-popup-body \{[^}]*padding: 4px 20px calc\((\d+)px \+/))
    renderGame()
    fireEvent.click(screen.getByRole('button', { name: 'Start level 1' }))
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start level 1' }).closest('.lhx-sp-go')).not.toBeNull()
  })

  it('gives the desktop tile board a real width, so it is not shrunk to its numbers', () => {
    // `.lhx-page` is a flex column: an item with auto side margins and no
    // width shrinks to its content. The cap alone collapsed the board to
    // sixteen ~40px tiles.
    const desktop = /@media \(min-width: 1000px\) \{\s*\.lhx-nt-grid \{([^}]*)\}/.exec(css)?.[1] || ''
    expect(desktop).toMatch(/width: 100%;/)
    expect(desktop).toMatch(/margin: 0 auto;/)
    // Square board, so the cap follows the screen's height too. 350px is the
    // header, the line above the board and the Clear row under it (the row
    // added 60px to the 290 this was before): all four rows of tiles AND the
    // Clear button stay on a laptop screen.
    expect(desktop).toMatch(/max-width: clamp\(280px, calc\(100vh - 350px\), 560px\);/)
    // The Clear row is as wide as the board it sits under.
    const foot = /\.lhx-nt-foot \{\s*width: 100%; max-width: clamp\(280px, calc\(100vh - 350px\), 560px\); margin: 0 auto;/
    expect(foot.test(css)).toBe(true)
    const page = readFileSync('src/shared/styles/learnerTheme.css', 'utf8')
    expect(/\n\.lhx-page \{[^}]*display: flex;[^}]*flex-direction: column;/.test(page)).toBe(true)
  })
})
