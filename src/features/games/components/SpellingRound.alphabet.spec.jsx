/**
 * A hard Spelling stage: the board is the whole alphabet.
 *
 * What is pinned here is what makes the stage harder than the tiles, and what
 * must not change with it:
 *   - all 26 letters are on the board, in order, whatever the word is;
 *   - a letter can be used twice, and its tile never goes away;
 *   - nothing is judged until Check, and Undo takes one letter back;
 *   - a keyboard types on it, and the tiles are still there for a learner
 *     who has no keyboard.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: null, userProfile: null }) }))
vi.mock('../lib/gameSounds', () => ({
  playCorrect: vi.fn(), playWrong: vi.fn(), playWin: vi.fn(), primeSounds: vi.fn(),
  isMuted: vi.fn(() => false), toggleMute: vi.fn(() => true),
}))
vi.mock('../lib/spellingSpeech', () => ({
  speakWord: vi.fn(async () => {}),
  speakChunk: vi.fn(async () => {}),
  stopSpeech: vi.fn(),
  speechAvailable: () => true,
  warmWord: vi.fn(async () => true),
  warmWords: vi.fn(async () => {}),
  preloadWords: vi.fn(async () => ({ total: 0, ready: 0, unvoiced: 0 })),
  CHUNK_RATE: 0.7,
}))

import SpellingRound from './SpellingRound'

const WORDS = [
  { word: 'LETTER', clue: 'Post the ___ today.', band: 'double', audio: '', source: null },
  { word: 'RABBIT', clue: 'The ___ ran into the maize.', band: 'double', audio: '', source: null },
]

const tiles = () => [...document.querySelectorAll('.lhx-sp-tile')]
const slots = () => [...document.querySelectorAll('.lhx-sp-slot')].map((s) => s.textContent)
const tap = (letter) => fireEvent.click(tiles().find((t) => t.textContent === letter))

function renderRound(props = {}) {
  const onPoolChange = vi.fn()
  const onFinish = vi.fn()
  render(
    <SpellingRound
      words={WORDS}
      stage={9}
      band="double"
      chapterTitle="Double trouble"
      session="s1"
      onPoolChange={onPoolChange}
      onPosition={vi.fn()}
      onExit={vi.fn()}
      onFinish={onFinish}
      onEvent={vi.fn()}
      {...props}
    />,
  )
  return { onPoolChange, onFinish }
}

beforeEach(() => { vi.clearAllMocks() })

describe('Spelling — a hard stage on the full alphabet', () => {
  it('shows all 26 letters in order, and says a letter can be used again', () => {
    renderRound({ alphabet: true })
    expect(tiles().map((t) => t.textContent).join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
    expect(screen.getByRole('group', { name: 'Alphabet, A to Z' })).toBeInTheDocument()
    expect(screen.getByText('All 26 letters')).toBeInTheDocument()
    expect(screen.getByText('Use a letter as often as you need')).toBeInTheDocument()
    expect(screen.getByText('Full alphabet')).toBeInTheDocument()
    // The slots still say how long the word is.
    expect(slots()).toHaveLength(6)
  })

  it('lets a letter be used twice and never takes its tile away', () => {
    renderRound({ alphabet: true })
    for (const letter of 'LETT') tap(letter)
    expect(slots().join('')).toBe('LETT')
    expect(tiles()).toHaveLength(26)
    expect(tiles().every((t) => !t.disabled && !t.classList.contains('is-used'))).toBe(true)
  })

  it('judges nothing until Check, and Undo takes one letter back', () => {
    const { onPoolChange } = renderRound({ alphabet: true })
    for (const letter of 'LETTER') tap(letter)
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }))
    expect(slots().join('')).toBe('LETTE')
    expect(onPoolChange).not.toHaveBeenCalled()
    tap('R')
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText(/Correct/)).toBeInTheDocument()
    expect(onPoolChange).toHaveBeenCalledTimes(1)
  })

  it('marks a wrong spelling wrong, with every letter still on the board', () => {
    renderRound({ alphabet: true })
    for (const letter of 'LETERR') tap(letter)
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText(/Not quite/)).toBeInTheDocument()
    expect(tiles()).toHaveLength(26)
  })

  it('types from a keyboard too, any letter, with the tiles still shown', () => {
    renderRound({ alphabet: true })
    for (const key of ['l', 'e', 'q']) fireEvent.keyDown(window, { key })
    // Q is not in the word. On this board it is still a letter the learner
    // may choose, so it lands in a slot like any other.
    expect(slots().join('')).toBe('LEQ')
    fireEvent.keyDown(window, { key: 'Backspace' })
    expect(slots().join('')).toBe('LE')
    expect(tiles()).toHaveLength(26)
  })

  it('an ordinary stage is unchanged: only the letters the round deals', () => {
    renderRound()
    expect(tiles().length).toBeLessThan(26)
    expect(screen.queryByText('All 26 letters')).toBeNull()
    expect(screen.queryByText('Full alphabet')).toBeNull()
    expect(document.querySelector('.lhx-sp-tiles').className).toBe('lhx-sp-tiles')
  })
})
