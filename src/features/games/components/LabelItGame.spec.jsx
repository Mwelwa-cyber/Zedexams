/**
 * Behaviour tests for Label It (`label_diagram`): choosing a diagram, placing
 * names by tapping and by dragging, marking, fixing red boxes, and the map's
 * exam-style questions, with the round saved once through useGameFinish.
 *
 * The diagrams here are small fixtures so the names on screen are known; the
 * real diagrams are checked by scripts/test-label-it.mjs.
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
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

import LabelItGame from './LabelItGame'
import { saveScore, reportGameStart } from '../services/gamesService'

const GAME = { id: 'label_it_g7', title: 'Label It', type: 'label_diagram', grade: 7, subject: 'social studies' }

const PLANT = {
  id: 'plant',
  title: 'A plant',
  kind: 'picture',
  subject: 'science',
  src: '/notes/plant.jpg',
  width: 400,
  height: 300,
  alt: 'A plant with four parts to label',
  prompt: 'Put each name in its box.',
  items: [
    { id: 'leaf', label: 'Leaf', x: 0.2, y: 0.2 },
    { id: 'stem', label: 'Stem', x: 0.5, y: 0.5 },
    { id: 'root', label: 'Root', x: 0.5, y: 0.9 },
    { id: 'flower', label: 'Flower', x: 0.8, y: 0.1 },
  ],
}

const MAP = {
  id: 'zambia',
  title: 'Map of Zambia',
  kind: 'map',
  subject: 'social',
  boxWidth: 25,
  alt: 'A map of Zambia',
  prompt: 'Put each name in its box.',
  items: [
    { id: 'bangweulu', label: 'Lake Bangweulu', at: { lake: 'bangweulu' }, box: [45, 21] },
    { id: 'kariba', label: 'Lake Kariba', at: { lake: 'kariba' }, box: [70, 79] },
    { id: 'northern', label: 'Northern Province', at: { province: 'no' }, box: [88, 21] },
    { id: 'lusaka', label: 'Lusaka', at: { town: 'Lusaka' }, box: [74, 62] },
  ],
  letters: [{ letter: 'L', at: { lake: 'kariba' } }],
  questions: [
    {
      id: 'lake_l',
      question: 'Name the lake marked L.',
      options: ['Kariba', 'Mweru', 'Tanganyika', 'Bangweulu'],
      answer: 'Kariba',
      why: 'Lake Kariba is on the Zambezi, in the south.',
      exam: 'ECZ 2024',
    },
  ],
}

function renderGame(diagrams = [PLANT, MAP]) {
  return render(
    <MemoryRouter>
      <LabelItGame game={GAME} diagrams={diagrams} />
    </MemoryRouter>,
  )
}

const bank = () => screen.getByRole('group', { name: 'Names to place' })
const chip = (name) => within(bank()).getByRole('button', { name })
const boxFor = (id) => document.querySelector(`[data-slot="${id}"]`)
const place = (name, slotId) => {
  fireEvent.click(chip(name))
  fireEvent.click(boxFor(slotId))
}

beforeEach(() => {
  vi.clearAllMocks()
  // The picture list keeps each learner's best stars on the device.
  window.localStorage.clear()
})

describe('LabelItGame', () => {
  it('opens on the chooser, reports the start, and a card opens its diagram', () => {
    renderGame()
    expect(reportGameStart).toHaveBeenCalledWith(GAME)
    expect(screen.getByText('A plant')).toBeInTheDocument()
    expect(screen.getByText(/1 exam-style question$/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('A plant').closest('button'))
    expect(screen.getByRole('img', { name: PLANT.alt })).toBeInTheDocument()
    // The bank is alphabetical, so box order gives nothing away.
    expect(within(bank()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Flower', 'Leaf', 'Root', 'Stem'])
    expect(screen.getByRole('button', { name: 'Place every name, then check' })).toBeDisabled()
  })

  it('tap a name, then a box: the name moves into the box; tap the box to take it back', () => {
    renderGame()
    fireEvent.click(screen.getByText('A plant').closest('button'))
    fireEvent.click(chip('Leaf'))
    expect(chip('Leaf')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(boxFor('leaf'))
    expect(boxFor('leaf')).toHaveTextContent('Leaf')
    expect(within(bank()).queryByRole('button', { name: 'Leaf' })).toBeNull()
    fireEvent.click(boxFor('leaf'))
    expect(boxFor('leaf')).not.toHaveTextContent('Leaf')
    expect(chip('Leaf')).toBeInTheDocument()
  })

  it('dragging a name onto a box places it', () => {
    renderGame()
    fireEvent.click(screen.getByText('A plant').closest('button'))
    const target = boxFor('stem')
    const original = document.elementFromPoint
    document.elementFromPoint = () => target
    try {
      const c = chip('Stem')
      fireEvent.pointerDown(c, { clientX: 10, clientY: 10, button: 0, pointerId: 1 })
      fireEvent.pointerMove(c, { clientX: 60, clientY: 80, pointerId: 1 })
      fireEvent.pointerUp(c, { clientX: 60, clientY: 80, pointerId: 1 })
    } finally {
      document.elementFromPoint = original
    }
    expect(boxFor('stem')).toHaveTextContent('Stem')
    // The floating copy is gone once the name lands.
    expect(document.querySelector('.lhx-li-ghost')).toBeNull()
  })

  it('check marks each box, only the first check scores, and the round saves once', async () => {
    renderGame()
    fireEvent.click(screen.getByText('A plant').closest('button'))
    place('Leaf', 'leaf')
    place('Root', 'root')
    place('Stem', 'flower')
    place('Flower', 'stem')
    fireEvent.click(screen.getByRole('button', { name: 'Check my answers' }))
    expect(screen.getByText(/You got 2 of 4/)).toBeInTheDocument()
    expect(boxFor('leaf').className).toContain('is-ok')
    expect(boxFor('stem').className).toContain('is-no')

    // Fix the two red boxes: take the names back and put them right.
    fireEvent.click(boxFor('stem'))
    fireEvent.click(boxFor('flower'))
    place('Stem', 'stem')
    place('Flower', 'flower')
    fireEvent.click(screen.getByRole('button', { name: 'Check my answers' }))
    expect(screen.getByText('Every box is right. Well done!')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'See my score' }))
    expect(screen.getByText('A plant done!')).toBeInTheDocument()
    expect(screen.getByText('You got 2 of 4 right first time.')).toBeInTheDocument()
    await waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 20, correct: 2, wrong: 2, accuracy: 50 })

    // Back to the chooser, where the plant shows its stars.
    fireEvent.click(screen.getByRole('button', { name: 'Label another picture' }))
    expect(screen.getByLabelText('Done, 1 of 3 stars')).toBeInTheDocument()
  })

  it('the map labels, then asks its questions with the reason after each answer', async () => {
    renderGame()
    fireEvent.click(screen.getByText('Map of Zambia').closest('button'))
    expect(screen.getByRole('img', { name: 'A map of Zambia' })).toBeInTheDocument()
    place('Lake Bangweulu', 'bangweulu')
    place('Lake Kariba', 'kariba')
    place('Northern Province', 'northern')
    place('Lusaka', 'lusaka')
    fireEvent.click(screen.getByRole('button', { name: 'Check my answers' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer the map questions' }))

    expect(screen.getByText('Like the exam')).toBeInTheDocument()
    expect(screen.getByText('Name the lake marked L.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Mweru/ }))
    expect(screen.getByText('Not quite. The answer is Kariba.')).toBeInTheDocument()
    expect(screen.getByText(MAP.questions[0].why)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'See my score' }))

    expect(screen.getByText('Map of Zambia done!')).toBeInTheDocument()
    await waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    expect(saveScore.mock.calls[0][0]).toMatchObject({ score: 40, correct: 4, wrong: 1 })
  })
})

/*
 * A BIGGER PICTURE ON A PHONE (the 2026-12-20 size check). On a 360px phone
 * the flower's boxes are about 17px tall with 9px names: readable, and hard
 * for a finger. Where a box sits is fixed by the lines drawn on the picture,
 * so the picture is what grows: a button draws it at 170% and it slides
 * sideways. Off until asked for, and phones only.
 */
describe('LabelItGame bigger picture', () => {
  const openPlant = () => {
    renderGame()
    fireEvent.click(screen.getByText('A plant').closest('button'))
  }
  const frame = () => document.querySelector('.lhx-li-zoom')

  it('starts on the whole picture, with a button to make it bigger', () => {
    openPlant()
    expect(frame().classList.contains('is-in')).toBe(false)
    // The picture and every box are inside the frame that will slide.
    expect(frame().querySelector('.lhx-li-fig')).toBeTruthy()
    expect(frame().querySelectorAll('[data-slot]')).toHaveLength(PLANT.items.length)
    const button = screen.getByRole('button', { name: 'Make the picture bigger' })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText(/Slide the picture sideways/)).toBeNull()
  })

  it('makes it bigger, says how to see the rest, and goes back', () => {
    openPlant()
    fireEvent.click(screen.getByRole('button', { name: 'Make the picture bigger' }))
    expect(frame().classList.contains('is-in')).toBe(true)
    expect(screen.getByText('Slide the picture sideways to see the rest of it.')).toBeInTheDocument()
    const back = screen.getByRole('button', { name: 'See the whole picture' })
    expect(back).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(back)
    expect(frame().classList.contains('is-in')).toBe(false)
    expect(screen.getByRole('button', { name: 'Make the picture bigger' })).toBeInTheDocument()
  })

  it('keeps every name where it was placed, and still places, while bigger', () => {
    openPlant()
    place('Leaf', 'leaf')
    fireEvent.click(screen.getByRole('button', { name: 'Make the picture bigger' }))
    expect(boxFor('leaf')).toHaveTextContent('Leaf')
    place('Root', 'root')
    expect(boxFor('root')).toHaveTextContent('Root')
    fireEvent.click(screen.getByRole('button', { name: 'See the whole picture' }))
    expect(boxFor('leaf')).toHaveTextContent('Leaf')
    expect(boxFor('root')).toHaveTextContent('Root')
  })

  it('is a phone-only control: hidden, and the zoom with it, on a wide screen', () => {
    const css = readFileSync('src/features/games/gamesProto.css', 'utf8')
    expect(css).toContain('.lhx-li-zoom-btn, .lhx-li-zoom-hint { display: none; }')
    const phone = /@media \(max-width: 599px\) \{\n {2}\.lhx-li-zoom\.is-in \{[\s\S]*?\n\}\n/.exec(css)?.[0] || ''
    expect(phone).toMatch(/\.lhx-li-zoom\.is-in \{[^}]*overflow-x: auto;/)
    expect(phone).toMatch(/\.lhx-li-zoom\.is-in > \.lhx-li-fig \{ width: 170%; max-width: none; margin-top: 0; \}/)
    expect(phone).toMatch(/\.lhx-li-zoom-btn \{[^}]*display: flex;[^}]*min-height: 44px;/)
    // Nothing about the zoom applies outside that query: a phone turned on
    // its side past 600px loses the button, so it must lose the zoom too.
    const outside = css.replace(phone, '')
    expect(outside).not.toMatch(/\.lhx-li-zoom\.is-in/)
    // The boxes grow because they are sized from the picture's own width.
    expect(css).toMatch(/\.lhx-li-fig \{[^}]*container-type: inline-size;/)
  })
})

describe('Label It: the picture list', () => {
  it('says how far the learner is, how to play, and which picture is up next', () => {
    renderGame()
    expect(screen.getByText('0 of 2 pictures done')).toBeInTheDocument()
    expect(screen.getByLabelText('0 of 6 stars')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Pictures done' }).getAttribute('aria-valuenow')).toBe('0')
    expect(screen.getByText('Tap a name, then tap its box. You can also drag a name to its box.')).toBeInTheDocument()
    const plant = screen.getByText('A plant').closest('button')
    expect(within(plant).getByText('Science')).toBeInTheDocument()
    expect(within(plant).getByText('Up next')).toBeInTheDocument()
    expect(within(plant).getByText('4 names to place')).toBeInTheDocument()
    expect(within(plant).getByText('Not played yet')).toBeInTheDocument()
    expect(plant.querySelector('.lhx-li-card-play').textContent).toBe('Play ▸')
    // Only one picture is "up next"; the other is simply open.
    expect(screen.getAllByText('Up next')).toHaveLength(1)
    expect(screen.getAllByText('Open')).toHaveLength(1)
  })

  it('keeps a finished picture\'s stars for the next visit, for this learner', async () => {
    const first = renderGame()
    fireEvent.click(screen.getByText('A plant').closest('button'))
    place('Leaf', 'leaf')
    place('Root', 'root')
    place('Stem', 'stem')
    place('Flower', 'flower')
    fireEvent.click(screen.getByRole('button', { name: 'Check my answers' }))
    fireEvent.click(screen.getByRole('button', { name: 'See my score' }))
    await waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    first.unmount()

    // A new visit: nothing in memory, only what the device kept.
    renderGame()
    expect(screen.getByText('1 of 2 pictures done')).toBeInTheDocument()
    expect(screen.getByLabelText('3 of 6 stars')).toBeInTheDocument()
    const plant = screen.getByText('A plant').closest('button')
    expect(within(plant).getByText('Done')).toBeInTheDocument()
    expect(within(plant).getByLabelText('Done, 3 of 3 stars')).toBeInTheDocument()
    expect(plant.querySelector('.lhx-li-card-play').textContent).toBe('Play again ▸')
    // The other picture is the one up next now.
    expect(screen.getAllByText('Up next')).toHaveLength(1)
    expect(within(plant).queryByText('Up next')).toBeNull()
    // Kept under this learner's own record, not the device's.
    expect(window.localStorage.getItem('zedexams:labelit:done:label_it_g7:learner:learner-1')).toBe('{"plant":3}')
    expect(window.localStorage.getItem('zedexams:labelit:done:label_it_g7')).toBeNull()
  })

  it('a broken saved record reads as nothing done', () => {
    window.localStorage.setItem('zedexams:labelit:done:label_it_g7:learner:learner-1', 'not json')
    renderGame()
    expect(screen.getByText('0 of 2 pictures done')).toBeInTheDocument()
  })
})

describe('Label It: your labels after a check', () => {
  const checkTwoWrong = () => {
    renderGame()
    fireEvent.click(screen.getByText('A plant').closest('button'))
    place('Leaf', 'leaf')
    place('Root', 'root')
    place('Stem', 'flower')
    place('Flower', 'stem')
    fireEvent.click(screen.getByRole('button', { name: 'Check my answers' }))
  }
  const yours = () => screen.getByRole('region', { name: 'Your labels' })

  it('lists every name with its verdict, and only the wrong ones can be tapped', () => {
    checkTwoWrong()
    expect(within(yours()).getByText('2 right, 2 to fix')).toBeInTheDocument()
    expect(within(yours()).getAllByRole('listitem')).toHaveLength(4)
    const taps = within(yours()).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    expect(taps.sort()).toEqual([
      'Flower, wrong. Tap to take this name back',
      'Stem, wrong. Tap to take this name back',
    ])
  })

  it('tapping a red name takes it back, exactly as tapping its box does', () => {
    checkTwoWrong()
    // "Flower" was put in the stem's box.
    fireEvent.click(within(yours()).getByRole('button', { name: 'Flower, wrong. Tap to take this name back' }))
    expect(boxFor('stem')).toHaveAttribute('aria-label', 'Empty box')
    expect(boxFor('stem').className).not.toContain('is-no')
    expect(chip('Flower')).toBeInTheDocument()
    // The other red name is still listed, and the right ones kept their mark.
    expect(within(yours()).getByRole('button', { name: 'Stem, wrong. Tap to take this name back' })).toBeInTheDocument()
    expect(boxFor('leaf').className).toContain('is-ok')
    // Taking a name back is not a check: nothing was saved, and Check waits.
    expect(saveScore).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Place every name, then check' })).toBeDisabled()
  })

  it('goes away once every box is right', () => {
    renderGame()
    fireEvent.click(screen.getByText('A plant').closest('button'))
    place('Leaf', 'leaf')
    place('Root', 'root')
    place('Stem', 'stem')
    place('Flower', 'flower')
    fireEvent.click(screen.getByRole('button', { name: 'Check my answers' }))
    expect(screen.queryByRole('region', { name: 'Your labels' })).toBeNull()
    expect(screen.getByText('Every box is right. Well done!')).toBeInTheDocument()
  })
})

afterEach(() => {
  vi.useRealTimers()
})
