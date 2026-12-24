/**
 * Behaviour tests for the fraction ladder engine.
 *
 * The rules here are the ones a rendering test would happily pass while the
 * game taught the wrong thing:
 *
 *   Only level 1 opens on a fresh device, and a locked level SAYS WHAT OPENS
 *   IT rather than showing a padlock and nothing else.
 *   The first stage of level 1 is PICTURES — a learner names what they see and
 *   is shown the written form only after they are right.
 *   A shade question is marked on how many pieces, not which.
 *   A wrong answer comes back with the misconception behind it, and the
 *   working is revealed one step at a time and then TAKEN AWAY for a retry.
 *   An equivalent fraction is accepted — 2/4 for 1/2 — with the line that says
 *   how it simplifies, which is the reason it is accepted.
 *   Finishing every stage passes the level and opens the next one; replaying a
 *   stage never pays twice.
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const auth = vi.hoisted(() => ({ currentUser: { uid: 'learner-1', displayName: 'Chanda' }, userProfile: { grade: 7 } }))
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
  playCorrect: vi.fn(), playWrong: vi.fn(), playWin: vi.fn(), primeSounds: vi.fn(),
  isMuted: vi.fn(() => false),
  toggleMute: vi.fn(() => true),
}))

import FractionLadderGame from './FractionLadderGame'
import { saveScore } from '../services/gamesService'
import { getTodaysChallenge, recordDailyPlay } from '../../../utils/dailyChallengeService'

// The device's original record (signed out), and learner-1's own record.
const STORE = 'zedexams:fraction-ladder:test_fraction_ladder'
const MINE = `${STORE}:learner:learner-1`

/**
 * A small pack of the same SHAPE as the shipped one, rather than the shipped
 * one itself: these tests are about the engine, and pinning them to real
 * content would make every content edit a spec edit.
 */
const GAME = {
  id: 'test_fraction_ladder',
  title: 'Fraction Ladder',
  type: 'fraction_ladder',
  grade: 7,
  questions: [
    /* level 1, stage 1 — pictures, no written fraction anywhere */
    {
      id: 'p1', level: 'basics', stage: 1, skill: 'name-unit-fraction', type: 'choice',
      stageTitle: 'Cutting things up', stageBlurb: 'A picture first, then the name.',
      prompt: 'What do we call the piece that was taken?',
      caption: 'The orange is cut into 4 equal pieces. One piece is taken.',
      visual: { shape: 'circle', object: 'orange', parts: 4, numerator: 1, shaded: 1 },
      options: [{ id: 'half', label: 'One half' }, { id: 'quarter', label: 'One quarter' }],
      answer: 'quarter',
      explanation: '4 equal pieces, and you take 1. We say one quarter.',
      reveal: { n: 1, d: 4 },
      misconceptions: [{ answer: 'half', code: 'wrong_piece_count', explanation: 'A half is when there are only 2 pieces.' }],
    },
    {
      id: 'p2', level: 'basics', stage: 1, skill: 'shade-a-fraction', type: 'shade',
      prompt: 'Shade one half of this bun.',
      caption: 'Tap the pieces to shade them.',
      visual: { shape: 'bar', object: 'bun', parts: 4 },
      want: 2,
      explanation: 'The bun has 4 pieces. Half means the same amount on each side, so 2 pieces.',
      reveal: { n: 2, d: 4, also: { n: 1, d: 2 } },
      misconceptions: [{ answer: '1', code: 'wrong_piece_count', explanation: 'One piece out of 4 is a quarter, not a half.' }],
    },
    /* level 1, stage 2 — a written answer, with working behind it */
    {
      id: 'p3', level: 'basics', stage: 2, skill: 'write-a-fraction', type: 'write',
      stageTitle: 'Writing them down', stageBlurb: 'Now you write it.',
      prompt: 'Half of a bun. Write it.',
      answer: '1/2', value: { n: 1, d: 2 },
      explanation: 'Two equal pieces, one taken.',
      workingSteps: [
        { title: 'How many pieces altogether?', math: 'The bottom is 2' },
        { title: 'How many are taken?', math: 'The top is 1' },
      ],
      misconceptions: [{ answer: '2/1', code: 'inverted', explanation: 'That is two wholes. The bottom holds how many pieces the bun was cut into.' }],
    },
    {
      id: 'p4', level: 'basics', stage: 2, skill: 'write-a-fraction', type: 'write',
      prompt: 'Three quarters. Write it.',
      answer: '3/4', value: { n: 3, d: 4 },
      explanation: 'Four equal pieces, three taken.',
    },
    /* level 2 */
    {
      id: 'p5', level: 'equal', stage: 1, skill: 'simplify', type: 'write',
      stageTitle: 'Making them simpler', stageBlurb: 'The smallest numbers that will do it.',
      prompt: 'Write 6/8 in its lowest terms.',
      answer: '3/4', value: { n: 3, d: 4 }, form: 'lowest',
      explanation: '6 and 8 both divide by 2.',
    },
    {
      id: 'p6', level: 'equal', stage: 1, skill: 'simplify', type: 'write',
      prompt: 'Write 10/25 in its lowest terms.',
      answer: '2/5', value: { n: 2, d: 5 }, form: 'lowest',
      explanation: '10 and 25 both divide by 5.',
    },
  ],
}

const draw = () => render(<MemoryRouter><FractionLadderGame game={GAME} /></MemoryRouter>)
const key = (label) => screen.getByRole('button', { name: label })

/** Open a level and start one of its stages. */
function openStage(levelLabel, stageLabel) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${levelLabel}`) }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${stageLabel}`) }))
  fireEvent.click(screen.getByRole('button', { name: /^Start/ }))
}

/** Type a fraction on the keypad the way a learner does, then check. */
function type(num, den) {
  fireEvent.click(screen.getByRole('button', { name: /^Top number/ }))
  for (const digit of String(num)) fireEvent.click(key(digit))
  fireEvent.click(screen.getByRole('button', { name: /^Bottom number/ }))
  for (const digit of String(den)) fireEvent.click(key(digit))
  fireEvent.click(screen.getByRole('button', { name: 'Check my answer' }))
}

const next = () => fireEvent.click(screen.getByRole('button', { name: /Next question|Finish the stage/ }))

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  auth.currentUser = { uid: 'learner-1', displayName: 'Chanda' }
})

describe('the ladder', () => {
  it('opens with only level 1 playable, and says what opens the rest', () => {
    draw()
    expect(screen.getByRole('button', { name: /^Level 1: What a fraction is/ })).not.toBeDisabled()
    expect(screen.getByRole('button', {
      name: /^Level 3: Which one is bigger\?, locked — opens after Level 2 — Equal fractions & simplifying/,
    })).toBeDisabled()
    // Level 9 names ALL of its prerequisites, earliest first, so the lock
    // points at the next thing to do rather than the furthest.
    expect(screen.getByRole('button', {
      name: /^Level 9: Fractions in real life, locked — opens after Level 4 — Adding fractions,.*and Level 8 — Fractions, decimals & percentages$/,
    })).toBeInTheDocument()
  })

  it('a level with no questions in the pack says so instead of opening on nothing', () => {
    // Levels 1 and 2 already passed on this device, so level 3 is OPEN — and
    // this pack has no level 3 questions. An open level that opens on nothing
    // is the failure; it must say so and stay shut.
    window.localStorage.setItem(STORE, JSON.stringify(['basics', 'equal']))
    draw()
    expect(screen.getByRole('button', {
      name: /^Level 3: Which one is bigger\?, no questions in this pack yet/,
    })).toBeDisabled()
  })

  it('a learner who climbed levels on the OLD stored shape keeps them', () => {
    window.localStorage.setItem(STORE, JSON.stringify(['basics']))
    draw()
    expect(screen.getByRole('button', { name: /^Level 1: What a fraction is, passed/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Level 2: Equal fractions & simplifying/ })).not.toBeDisabled()
  })

  it('a level shows its stages, and only the first is next', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: /^Level 1: What a fraction is/ }))
    expect(screen.getByRole('button', { name: /^Stage 1: Cutting things up.*Not played yet/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Stage 2: Writing them down.*Not played yet/ })).toBeInTheDocument()
    expect(screen.getByText('0 of 2 stages done')).toBeInTheDocument()
  })

  it('no stage of an open level is drawn as locked — every row says it can be played', () => {
    // Stage 2 is neither done nor next. It used to get the pale `is-l` number
    // and nothing else, which is the ladder's own lock look, on a stage that
    // was playable all along.
    const { container } = draw()
    fireEvent.click(screen.getByRole('button', { name: /^Level 1: What a fraction is/ }))
    const rows = [...container.querySelectorAll('.lhx-fl-stage')]
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row).not.toBeDisabled()
      expect(within(row).getByText('Play ▸')).toBeInTheDocument()
    }
    expect(rows[0].querySelector('.lhx-fl-sd').className).toBe('lhx-fl-sd is-n')
    expect(rows[1].querySelector('.lhx-fl-sd').className).toBe('lhx-fl-sd is-o')
    expect(container.querySelector('.lhx-fl-sd.is-l')).toBeNull()
    // Only the next stage is the filled button; the other is open, not next.
    expect(rows[0].querySelector('.lhx-fl-go').className).toBe('lhx-fl-go is-primary')
    expect(rows[1].querySelector('.lhx-fl-go').className).toBe('lhx-fl-go')
    expect(screen.getByRole('button', { name: /^Stage 2: Writing them down.*Not played yet\. Play it$/ })).toBeInTheDocument()

    // …and it really does open, out of order.
    fireEvent.click(rows[1])
    expect(screen.getByRole('button', { name: /^Start/ })).toBeInTheDocument()
  })

  it('a finished stage shows its stars and offers to be played again', () => {
    window.localStorage.setItem(STORE, JSON.stringify({
      version: 2, stars: { 'basics:1': 2 }, pool: {}, resume: null,
    }))
    const { container } = draw()
    fireEvent.click(screen.getByRole('button', { name: /^Level 1: What a fraction is/ }))
    const [first, second] = [...container.querySelectorAll('.lhx-fl-stage')]
    expect(first.querySelector('.lhx-fl-sd').className).toBe('lhx-fl-sd is-d')
    expect(within(first).getByLabelText('2 of 3 stars')).toBeInTheDocument()
    expect(within(first).getByText('Again')).toBeInTheDocument()
    expect(within(second).getByText('Play ▸')).toBeInTheDocument()
    expect(second.querySelector('.lhx-fl-go').className).toBe('lhx-fl-go is-primary')
  })
})

describe('the stylesheet keeps the states apart', () => {
  // jsdom applies no stylesheet, so these read the rules themselves. Both
  // failures were invisible to every rendering test above: the markup was
  // right and the paint was wrong.
  const css = readFileSync('src/features/games/gamesProto.css', 'utf8')
  const NIGHT = ":is(body.theme-midnight, html[data-theme='night'] body)"

  it('an open stage number is full ink, and the lock-coloured variant is gone', () => {
    expect(css).toMatch(/\.lhx-fl-sd\.is-o \{[^}]*color: var\(--lhx-ink\)/)
    expect(css).not.toMatch(/\.lhx-fl-sd\.is-l\b/)
  })

  it('Night restates right, wrong and picked, which the Night card rule outranks', () => {
    // `<night> .lhx-fl-opt` beats `.lhx-fl-opt.is-ok` on specificity, so each
    // state needs its own Night rule or all three paint as the plain card.
    for (const state of ['is-picked', 'is-ok', 'is-no']) {
      expect(css).toContain(`${NIGHT} :is(.lhx-fl-opt, .lhx-fl-po).${state} {`)
    }
    expect(css).toContain(`${NIGHT} .lhx-fl-sd.is-o {`)
    expect(css).toContain(`${NIGHT} .lhx-fl-go {`)
  })

  it('the Night rules answer to the learner Night theme, not only the workspace one', () => {
    // Learner Night is `body.theme-midnight`. The workspace attribute on
    // <html> only comes up 'night' when the device also prefers dark, so a
    // rule keyed to it alone leaves Night ink on a white card.
    expect(css).not.toMatch(/^html\[data-theme='night'\] \.lhx-f/m)
  })
})

describe('level 1 teaches with pictures before the symbol', () => {
  it('the first stage shows a real partition and no written fraction', () => {
    draw()
    openStage('Level 1', 'Stage 1')
    // The picture is exact: four equal wedges, one shaded, and its accessible
    // name says so in words rather than leaving a screen reader with an SVG.
    expect(screen.getByRole('img', { name: /orange in 4 equal pieces, 1 shaded — one quarter/ })).toBeInTheDocument()
    // Nothing on the screen is a written fraction yet.
    expect(screen.queryByRole('math')).toBeNull()
    expect(screen.getByText('What do we call the piece that was taken?')).toBeInTheDocument()
  })

  it('a correct answer is where the written form is introduced', () => {
    draw()
    openStage('Level 1', 'Stage 1')
    fireEvent.click(screen.getByRole('button', { name: /One quarter/ }))
    expect(screen.getByText(/We say one quarter/)).toBeInTheDocument()
    // …and NOW the symbol appears, read aloud as words rather than "one four".
    expect(screen.getByRole('math', { name: 'one quarter' })).toBeInTheDocument()
  })

  it('a naming round shows the picture BEFORE it asks — see it, then name it', () => {
    const { container } = draw()
    openStage('Level 1', 'Stage 1')
    const card = container.querySelector('.lhx-fl-card')
    const order = [...card.children].map((el) => el.className)
    expect(order.indexOf('lhx-fv is-md is-circle')).toBeLessThan(order.indexOf('lhx-fl-q'))
  })

  it('a "do one yourself" round asks FIRST — an instruction under the thing is read second', () => {
    const { container } = draw()
    openStage('Level 1', 'Stage 1')
    fireEvent.click(screen.getByRole('button', { name: /One quarter/ }))
    next()
    const card = container.querySelector('.lhx-fl-card')
    const order = [...card.children].map((el) => el.className)
    expect(order.indexOf('lhx-fl-q')).toBeLessThan(order.indexOf('lhx-fv is-md is-bar'))
  })

  it('the learner\'s own shading is still on the screen while they are told about it', () => {
    draw()
    openStage('Level 1', 'Stage 1')
    fireEvent.click(screen.getByRole('button', { name: /One quarter/ }))
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Piece 3 of 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Piece 4 of 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check my answer' }))
    // Not the pack's shading (which is none) — the two pieces the learner tapped.
    expect(screen.getByRole('img', { name: /bun in 4 equal pieces, 2 shaded — two quarters/ })).toBeInTheDocument()
  })

  it('a wrong answer is answered by name, not by a red cross', () => {
    draw()
    openStage('Level 1', 'Stage 1')
    fireEvent.click(screen.getByRole('button', { name: /One half/ }))
    expect(screen.getByText(/only 2 pieces/)).toBeInTheDocument()
  })

  it('shading is marked on HOW MANY pieces, not which', () => {
    draw()
    openStage('Level 1', 'Stage 1')
    fireEvent.click(screen.getByRole('button', { name: /One quarter/ }))
    next()

    // Two pieces from the RIGHT-hand end is still one half.
    fireEvent.click(screen.getByRole('button', { name: 'Piece 3 of 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Piece 4 of 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check my answer' }))
    expect(screen.getByText(/same amount on each side/)).toBeInTheDocument()
    // Two quarters and one half, side by side — the equivalence made visible.
    expect(screen.getByRole('math', { name: 'two quarters' })).toBeInTheDocument()
    expect(screen.getByRole('math', { name: 'one half' })).toBeInTheDocument()
  })

  it('shading the wrong number names what went wrong', () => {
    draw()
    openStage('Level 1', 'Stage 1')
    fireEvent.click(screen.getByRole('button', { name: /One quarter/ }))
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Piece 1 of 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check my answer' }))
    expect(screen.getByText(/a quarter, not a half/)).toBeInTheDocument()
  })

  it('a tapped region can be untapped, and nothing can be checked while empty', () => {
    draw()
    openStage('Level 1', 'Stage 1')
    fireEvent.click(screen.getByRole('button', { name: /One quarter/ }))
    next()
    expect(screen.getByRole('button', { name: 'Check my answer' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Piece 1 of 4' }))
    expect(screen.getByRole('button', { name: 'Check my answer' })).not.toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Piece 1 of 4' }))
    expect(screen.getByRole('button', { name: 'Check my answer' })).toBeDisabled()
  })
})

describe('a written answer', () => {
  it('accepts an equivalent fraction and says how it simplifies', () => {
    draw()
    openStage('Level 1', 'Stage 2')
    type(2, 4)
    expect(screen.getByText("That's right")).toBeInTheDocument()
    expect(screen.getByText(/simplifies to one half/)).toBeInTheDocument()
  })

  it('refuses an equivalent only where the question asks for lowest terms', () => {
    window.localStorage.setItem(STORE, JSON.stringify(['basics']))
    draw()
    openStage('Level 2', 'Stage 1')
    type(6, 8)
    expect(screen.getByText('Right amount, wrong form')).toBeInTheDocument()
    expect(screen.getByText(/asks for lowest terms/)).toBeInTheDocument()
  })

  it('a wrong answer comes back with the misconception behind it', () => {
    draw()
    openStage('Level 1', 'Stage 2')
    type(2, 1)
    expect(screen.getByText(/The bottom holds how many pieces/)).toBeInTheDocument()
  })

  it('an empty pad cannot be checked at all', () => {
    draw()
    openStage('Level 1', 'Stage 2')
    expect(screen.getByRole('button', { name: 'Check my answer' })).toBeDisabled()
  })

  it('delete steps back to the box before it once the current one is empty', () => {
    draw()
    openStage('Level 1', 'Stage 2')
    fireEvent.click(screen.getByRole('button', { name: /^Bottom number/ }))
    fireEvent.click(key('4'))
    expect(screen.getByRole('button', { name: 'Bottom number, 4' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByRole('button', { name: 'Bottom number, empty' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    // Focus has stepped back to the top box, so the next digit lands there.
    fireEvent.click(key('1'))
    expect(screen.getByRole('button', { name: 'Top number, 1' })).toBeInTheDocument()
  })
})

describe('the working, and the retry that follows it', () => {
  it('reveals one step at a time and then hands the question back with no help', () => {
    draw()
    openStage('Level 1', 'Stage 2')
    type(2, 1)

    fireEvent.click(screen.getByRole('button', { name: /Show me the working/ }))
    // Nothing is revealed until the learner asks for it — a solution dropped
    // whole is read as a paragraph and skimmed.
    expect(screen.queryByText('How many pieces altogether?')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Show step 1' }))
    // Step 1 only. Step 2's content is not on the page yet — not dimmed, absent.
    expect(screen.getByText('How many pieces altogether?')).toBeInTheDocument()
    expect(screen.queryByText('How many are taken?')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Show step 2' }))
    expect(screen.getByText('How many are taken?')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Now you try it again/ }))
    expect(screen.getByText('Your turn — no help this time.')).toBeInTheDocument()
    // Everything is gone: the steps, the feedback, the answer.
    expect(screen.queryByText('How many pieces altogether?')).toBeNull()
    expect(screen.queryByText(/The bottom holds how many pieces/)).toBeNull()
  })

  it('getting it right in the retry says so, and marks it for a later return', () => {
    draw()
    openStage('Level 1', 'Stage 2')
    type(2, 1)
    fireEvent.click(screen.getByRole('button', { name: /Show me the working/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Show step 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show step 2' }))
    fireEvent.click(screen.getByRole('button', { name: /Now you try it again/ }))
    type(1, 2)
    expect(screen.getByText(/goes on your practice list/)).toBeInTheDocument()
  })

  it('the help can be declined without the miss being undone', () => {
    draw()
    openStage('Level 1', 'Stage 2')
    type(2, 1)
    fireEvent.click(screen.getByRole('button', { name: 'Skip — I see it' }))
    expect(screen.getByRole('button', { name: /Next question/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show me the working/ })).toBeNull()
    // The miss is on the record: the ladder offers it back.
    next()
    type(3, 4)
    fireEvent.click(screen.getByRole('button', { name: /Finish the stage/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to the stages' }))
    fireEvent.click(screen.getByRole('button', { name: /Back to the levels/ }))
    expect(screen.getByText(/1 thing to come back to/)).toBeInTheDocument()
  })

  it('a question with no working offers none, rather than an invented one', () => {
    draw()
    openStage('Level 1', 'Stage 2')
    type(1, 2)
    next()
    // p4 carries no workingSteps.
    type(9, 9)
    expect(screen.queryByRole('button', { name: /Show me the working/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'I see it' })).toBeInTheDocument()
  })
})

describe('stages, stars and the level pass', () => {
  it('finishing a stage scores it once and records the stars', async () => {
    draw()
    openStage('Level 1', 'Stage 2')
    type(1, 2)
    next()
    type(3, 4)
    fireEvent.click(screen.getByRole('button', { name: /Finish the stage/ }))

    expect(screen.getByLabelText('3 of 3 stars')).toBeInTheDocument()
    expect(screen.getByText('2 of 2 right first time')).toBeInTheDocument()
    // `finish` is async — the score write is a promise, not a render.
    await vi.waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    expect(saveScore.mock.calls[0][0].correct).toBe(2)
    expect(JSON.parse(window.localStorage.getItem(MINE)).stars).toHaveProperty('basics:2')
    // Paid once the save succeeded, in this learner's own record.
    await vi.waitFor(() => expect(JSON.parse(window.localStorage.getItem(MINE)).claimed).toEqual(['basics:2']))
  })

  it('a stage that went badly earns fewer stars, and still counts as played', () => {
    draw()
    openStage('Level 1', 'Stage 2')
    type(2, 1)
    fireEvent.click(screen.getByRole('button', { name: 'Skip — I see it' }))
    next()
    type(9, 9)
    fireEvent.click(screen.getByRole('button', { name: 'I see it' }))
    fireEvent.click(screen.getByRole('button', { name: /Finish the stage/ }))
    expect(screen.getByLabelText('0 of 3 stars')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the stages' }))
    expect(screen.getByRole('button', { name: /^Stage 2: Writing them down.*Done, 0 of 3 stars/ })).toBeInTheDocument()
  })

  it('every stage done passes the level and opens the next one', () => {
    draw()
    // Stage 1 — the pictures.
    openStage('Level 1', 'Stage 1')
    fireEvent.click(screen.getByRole('button', { name: /One quarter/ }))
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Piece 1 of 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Piece 2 of 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check my answer' }))
    fireEvent.click(screen.getByRole('button', { name: /Finish the stage/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to the stages' }))
    // The level is not passed on one stage.
    fireEvent.click(screen.getByRole('button', { name: /Back to the levels/ }))
    expect(screen.getByRole('button', { name: /^Level 2: Equal fractions & simplifying, locked/ })).toBeDisabled()

    // Stage 2 — the written ones.
    openStage('Level 1', 'Stage 2')
    type(1, 2)
    next()
    type(3, 4)
    fireEvent.click(screen.getByRole('button', { name: /Finish the stage/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to the stages' }))
    fireEvent.click(screen.getByRole('button', { name: /Back to the levels/ }))

    expect(screen.getByRole('button', { name: /^Level 1: What a fraction is, passed/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Level 2: Equal fractions & simplifying/ })).not.toBeDisabled()
  })

  it('replaying a stage can raise its stars and never pays twice', () => {
    // A stage played badly (and saved), then played perfectly.
    window.localStorage.setItem(MINE, JSON.stringify({
      version: 2, stars: { 'basics:2': 1 }, pool: {}, resume: null, claimed: ['basics:2'],
    }))
    draw()
    openStage('Level 1', 'Stage 2')
    type(1, 2)
    next()
    type(3, 4)
    fireEvent.click(screen.getByRole('button', { name: /Finish the stage/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to the stages' }))
    expect(screen.getByRole('button', { name: /^Stage 2: Writing them down.*Done, 3 of 3 stars/ })).toBeInTheDocument()
    const stored = JSON.parse(window.localStorage.getItem(MINE))
    expect(Object.keys(stored.stars)).toEqual(['basics:2'])
    expect(saveScore).not.toHaveBeenCalled()
  })
})

/*
 * The first play of a stage counts for the weekly games leaderboard; a replay
 * is practice, for stars only (owner decision, 2026-12-19 — the rule Number
 * Path already follows). Saving the round is what puts its points on the
 * board, so "does not count" is asserted where it is true: on `saveScore`.
 */
describe('a replay is practice, for stars only', () => {
  const NOTE = 'Your first play of each stage counts for the leaderboard. Play a stage again to win more stars.'
  const PRACTICE = 'Practice round: this one is for stars. Leaderboard points come from your first play of a stage.'
  const playStageTwo = () => {
    type(1, 2)
    next()
    type(3, 4)
    fireEvent.click(screen.getByRole('button', { name: /Finish the stage/ }))
  }
  const xpCard = () => document.querySelector('.lhx-win-points')

  it('the stage list says, before any tap, that only a first play counts for the leaderboard', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: /^Level 1/ }))
    expect(screen.getByText(NOTE)).toBeInTheDocument()
  })

  it('a stage saved before is not saved again, and the win screen says it was practice', async () => {
    window.localStorage.setItem(MINE, JSON.stringify({
      version: 2, stars: { 'basics:2': 1 }, pool: {}, resume: null, claimed: ['basics:2'],
    }))
    draw()
    openStage('Level 1', 'Stage 2')
    playStageTwo()

    expect(screen.getByText(PRACTICE)).toBeInTheDocument()
    // The stars are still this round's, and the XP card promises nothing.
    expect(screen.getByLabelText('3 of 3 stars')).toBeInTheDocument()
    expect(within(xpCard()).getByText('+0')).toBeInTheDocument()
    // `finish` is async where it runs at all — give a stray call its turn.
    await Promise.resolve()
    await Promise.resolve()
    expect(saveScore).not.toHaveBeenCalled()
  })

  it('a stage that ended on no stars is still a replay the next time', async () => {
    // Zero stars is a played stage. Otherwise failing on purpose would bank
    // points for as long as a learner cared to repeat it.
    window.localStorage.setItem(MINE, JSON.stringify({
      version: 2, stars: { 'basics:2': 0 }, pool: {}, resume: null, claimed: ['basics:2'],
    }))
    draw()
    openStage('Level 1', 'Stage 2')
    playStageTwo()
    expect(screen.getByText(PRACTICE)).toBeInTheDocument()
    await Promise.resolve()
    await Promise.resolve()
    expect(saveScore).not.toHaveBeenCalled()
  })

  it('a first play is saved once, and practising it again straight away saves nothing more', async () => {
    draw()
    openStage('Level 1', 'Stage 2')
    playStageTwo()
    await vi.waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(JSON.parse(window.localStorage.getItem(MINE)).claimed).toContain('basics:2'))
    // A first play is not a practice round, and must not be labelled one.
    expect(screen.queryByText(/Practice round/)).not.toBeInTheDocument()
    expect(within(xpCard()).queryByText('+0')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Practise this stage again' }))
    fireEvent.click(screen.getByRole('button', { name: /^Start/ }))
    playStageTwo()
    expect(screen.getByText(PRACTICE)).toBeInTheDocument()
    expect(within(xpCard()).getByText('+0')).toBeInTheDocument()
    await Promise.resolve()
    await Promise.resolve()
    expect(saveScore).toHaveBeenCalledTimes(1)
  })

  it('the first play of a SECOND stage in the same sitting is saved too', async () => {
    // The other half of the rule, and a bug of its own: `finish` latches after
    // its first call and nothing released it, so in one sitting only the first
    // finished stage ever reached the leaderboard.
    draw()
    openStage('Level 1', 'Stage 1')
    fireEvent.click(screen.getByRole('button', { name: /One quarter/ }))
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Piece 1 of 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Piece 2 of 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check my answer' }))
    fireEvent.click(screen.getByRole('button', { name: /Finish the stage/ }))
    await vi.waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: 'Back to the stages' }))
    fireEvent.click(screen.getByRole('button', { name: /^Stage 2/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Start/ }))
    playStageTwo()
    await vi.waitFor(() => expect(saveScore).toHaveBeenCalledTimes(2))
    expect(screen.queryByText(/Practice round/)).not.toBeInTheDocument()
  })
})

/*
 * A stage's points count once they are SAVED, for the learner who saved them.
 * Stars are kept the moment a stage ends; before, finishing was enough to make
 * every later play a replay, so a failed save, a stage played signed out, or
 * another learner's play on the same phone meant those points were lost.
 */
describe('a stage counts until its score is saved, per learner', () => {
  const PRACTICE = /Practice round: this one is for stars\./
  const playStageTwo = () => {
    type(1, 2)
    next()
    type(3, 4)
    fireEvent.click(screen.getByRole('button', { name: /Finish the stage/ }))
  }

  it('(a) a stage whose save failed still counts next time', async () => {
    saveScore.mockResolvedValueOnce({ ok: false, reason: 'unavailable' })
    draw()
    openStage('Level 1', 'Stage 2')
    playStageTwo()
    await vi.waitFor(() => expect(screen.getByText('Score not saved. Check your connection and play again.')).toBeInTheDocument())
    expect(JSON.parse(window.localStorage.getItem(MINE)).claimed).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Practise this stage again' }))
    fireEvent.click(screen.getByRole('button', { name: /^Start/ }))
    playStageTwo()
    await vi.waitFor(() => expect(saveScore).toHaveBeenCalledTimes(2))
    expect(screen.queryByText(PRACTICE)).not.toBeInTheDocument()
    await vi.waitFor(() => expect(JSON.parse(window.localStorage.getItem(MINE)).claimed).toEqual(['basics:2']))
  })

  it('(b) a stage played signed out keeps its stars after sign-in and still counts once', async () => {
    auth.currentUser = null
    saveScore.mockResolvedValueOnce({ ok: false, skipped: true, reason: 'not_signed_in' })
    const { rerender } = draw()
    openStage('Level 1', 'Stage 2')
    playStageTwo()
    expect(screen.getByText(/Sign in and your next scores will be kept/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the stages' }))
    expect(JSON.parse(window.localStorage.getItem(STORE)).stars).toHaveProperty('basics:2')

    auth.currentUser = { uid: 'learner-1', displayName: 'Chanda' }
    rerender(<MemoryRouter><FractionLadderGame game={GAME} /></MemoryRouter>)
    // The stars came with the learner…
    expect(screen.getByRole('button', { name: /^Stage 2: Writing them down.*Done, 3 of 3 stars/ })).toBeInTheDocument()
    // …and the stage was never saved, so this play counts.
    fireEvent.click(screen.getByRole('button', { name: /^Stage 2/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Start/ }))
    playStageTwo()
    await vi.waitFor(() => expect(saveScore).toHaveBeenCalledTimes(2))
    expect(screen.queryByText(PRACTICE)).not.toBeInTheDocument()
  })

  it('(c) on a shared phone, another learner\'s stages are not this learner\'s replays', async () => {
    // Learner 2 took over the device's old record and saved the stage.
    window.localStorage.setItem(STORE, JSON.stringify({ version: 2, stars: { 'basics:2': 3 }, pool: {}, resume: null }))
    window.localStorage.setItem(`${STORE}:moved-to`, JSON.stringify('learner-2'))
    window.localStorage.setItem(`${STORE}:learner:learner-2`, JSON.stringify({
      version: 2, stars: { 'basics:2': 3 }, pool: {}, resume: null, claimed: ['basics:2'],
    }))
    draw()
    openStage('Level 1', 'Stage 2')
    playStageTwo()
    await vi.waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    expect(screen.queryByText(PRACTICE)).not.toBeInTheDocument()
    expect(JSON.parse(window.localStorage.getItem(`${STORE}:learner:learner-2`)).claimed).toEqual(['basics:2'])
  })

  it('(d) a practice replay still completes today\'s daily challenge, without saving a score', async () => {
    getTodaysChallenge.mockResolvedValueOnce({ game: GAME })
    recordDailyPlay.mockResolvedValueOnce({ isDaily: true, bumped: true, streak: 4, longestStreak: 4 })
    window.localStorage.setItem(MINE, JSON.stringify({
      version: 2, stars: { 'basics:2': 2 }, pool: {}, resume: null, claimed: ['basics:2'],
    }))
    draw()
    openStage('Level 1', 'Stage 2')
    playStageTwo()
    await vi.waitFor(() => expect(recordDailyPlay).toHaveBeenCalledWith({ gameId: GAME.id, dailyGameId: GAME.id }))
    await vi.waitFor(() => expect(screen.getByText(/Daily challenge done\. Challenge days in a row: 4/)).toBeInTheDocument())
    expect(screen.getByText(PRACTICE)).toBeInTheDocument()
    expect(saveScore).not.toHaveBeenCalled()
  })
})

describe('leaving and coming back', () => {
  it('a stage left part way is offered back, with the answers already given', () => {
    draw()
    openStage('Level 1', 'Stage 2')
    type(1, 2)
    next()
    // The learner walks away here. A reload re-mounts the engine from storage.
    screen.unmount?.()
    const stored = JSON.parse(window.localStorage.getItem(MINE))
    expect(stored.resume.answered).toHaveLength(1)
    expect(stored.resume.stageNumber).toBe(2)
  })

  it('a finished stage is saved with its misses, accuracy and best run', async () => {
    draw()
    openStage('Level 1', 'Stage 2')
    type(1, 2)
    next()
    type(3, 4)
    next()
    await vi.waitFor(() => expect(saveScore).toHaveBeenCalledTimes(1))
    expect(saveScore.mock.calls[0][0]).toMatchObject({ correct: 2, wrong: 0, accuracy: 100, bestStreak: 2 })
  })

  it('resuming picks up at the next question rather than the first', () => {
    window.localStorage.setItem(STORE, JSON.stringify({
      version: 2,
      stars: {},
      pool: {},
      resume: {
        levelId: 'basics', stageNumber: 2, index: 1, score: 20, session: 's',
        answered: [{ id: 'p3', correct: true, firstTry: true }],
      },
    }))
    draw()
    fireEvent.click(screen.getByRole('button', { name: /Carry on where you stopped/ }))
    // Question 2 of 2 — the first is not replayed and is not paid for again.
    expect(screen.getByText(/Question 2 of 2/)).toBeInTheDocument()
    expect(screen.getByText('Three quarters. Write it.')).toBeInTheDocument()
  })

  it('a snapshot for a stage already finished is not offered', () => {
    window.localStorage.setItem(STORE, JSON.stringify({
      version: 2,
      stars: { 'basics:2': 3 },
      pool: {},
      resume: {
        levelId: 'basics', stageNumber: 2, index: 1, score: 20, session: 's',
        answered: [{ id: 'p3', correct: true, firstTry: true }],
      },
    }))
    draw()
    expect(screen.queryByRole('button', { name: /Carry on where you stopped/ })).toBeNull()
  })
})

describe('the review list', () => {
  it('names the skill and the mistake that keeps coming back', () => {
    window.localStorage.setItem(STORE, JSON.stringify({
      version: 2,
      stars: {},
      resume: null,
      pool: {
        'write-a-fraction': { correct: 0, sessions: [], misses: 2, recoveries: 0, dueAt: 2, codes: { inverted: 2 } },
      },
    }))
    draw()
    fireEvent.click(screen.getByRole('button', { name: /things to come back to|thing to come back to/ }))
    const list = screen.getByText('Write a fraction').closest('li')
    expect(within(list).getByText(/wrote the top and bottom the other way round/i)).toBeInTheDocument()
  })

  it('is not offered at all when nothing is waiting', () => {
    draw()
    expect(screen.queryByText(/to come back to/)).toBeNull()
  })
})
