/**
 * The live music card (Grade 7 Expressive Arts 3.x): keys, staff, tunes and
 * claps, with sound made on the phone. The audio here is a stand-in whose clock
 * the test turns by hand.
 */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, render, screen, fireEvent } from '@testing-library/react'
import ReaderBlock from './ReaderBlock'
import { coerceStudyBlocks, studyBlocksWriteSchema } from '../lib/studySchema'
import { isReaderNote } from './readerCore'
import { setMuted } from '../../../utils/soundEffects'

const made = []
let clock = null
const param = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} })
class FakeAudio {
  constructor() { made.push(this); this.state = 'running'; this.sampleRate = 1000; this.destination = {}; this.started = []; this.stopped = []; clock = this; this.currentTime = 0 }
  node(kind) {
    const n = { kind, connect() {}, gain: param(), Q: param(), frequency: { setValueAtTime: (f) => { n.freq = f } } }
    n.start = (at) => { n.at = at; this.started.push(n) }
    n.stop = (at) => { n.end = at; this.stopped.push(n) }
    return n
  }
  createGain() { return this.node('gain') }
  createOscillator() { return this.node('osc') }
  createBiquadFilter() { return this.node('filter') }
  createBufferSource() { return this.node('noise') }
  createBuffer(_, n, rate) { return { sampleRate: rate, getChannelData: () => new Float32Array(n) } }
}

let frames = []
/** Move the audio clock on and let the card look at it once. */
const at = (t) => act(() => { clock.currentTime = t; const now = frames; frames = []; now.forEach((f) => f()) })

beforeEach(() => {
  setMuted(false)
  frames = []
  vi.stubGlobal('AudioContext', FakeAudio)
  vi.stubGlobal('requestAnimationFrame', (f) => frames.push(f))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  if (clock) { clock.started = []; clock.stopped = []; clock.currentTime = 0 }
})
afterEach(() => { vi.unstubAllGlobals(); setMuted(false) })

const card = (more) => render(<ReaderBlock block={{ type: 'musiclab', clef: 'treble', replaces: [], ...more }} />)
const tap = (name) => fireEvent.click(screen.getByRole('button', { name }))
const says = () => screen.getAllByRole('status')[0].textContent
/** The strongest sound of each note struck, in order. */
const heard = () => clock.started.filter((n) => n.kind === 'osc').filter((_, i) => i % 3 === 0).map((n) => Math.round(n.freq))

describe('live music card: keys', () => {
  it('makes no sound before a tap, then plays, names and writes the note', () => {
    const before = made.length
    const { container } = card({ mode: 'keys' })
    expect(made.length).toBe(before)
    expect(container.querySelectorAll('ellipse')).toHaveLength(0)
    tap('G')
    expect(says()).toBe('This is G. Its sol-fa name is so.')
    expect(heard()).toEqual([392])
    expect(container.querySelectorAll('ellipse')).toHaveLength(1)
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Second line: G (so).')
    tap('High C')
    expect(says()).toBe("This is C. Its sol-fa name is doh'.")
    expect(heard()).toEqual([392, 523])
  })

  it('waits for the right key and points the way after a wrong one', () => {
    card({ mode: 'keys', asks: [{ q: 'Tap middle C.', want: 'C4', yes: 'Below the staff.' }, { q: 'Tap E, high up.', want: 'E5', yes: '' }] })
    // The keyboard reaches as far as the instructions need.
    expect(screen.getByRole('group', { name: 'Piano keys' }).querySelectorAll('button')).toHaveLength(10)
    tap('A')
    expect(screen.getByText(/further to the left/)).toBeTruthy()
    tap('Middle C')
    expect(screen.getByText('Below the staff.')).toBeTruthy()
    tap('Next →')
    tap('E')
    expect(screen.getByText(/further to the right/)).toBeTruthy()
    tap('High E')
    tap('Finish')
    expect(screen.getByRole('button', { name: '↺ Start again' })).toBeTruthy()
  })
})

describe('live music card: staff', () => {
  it('puts a note where the learner taps, in the names of its clef', () => {
    const { container, unmount } = card({ mode: 'staff' })
    expect(container.querySelectorAll('rect[data-pitch]')).toHaveLength(13)
    fireEvent.click(container.querySelector('[data-pitch="A4"]'))
    expect(says()).toBe('Second space: A (la).')
    fireEvent.click(container.querySelector('[data-pitch="C4"]'))
    expect(says()).toBe('Ledger line below the staff: middle C (doh).')
    unmount()
    const bass = card({ mode: 'staff', clef: 'bass' })
    fireEvent.click(bass.container.querySelector('[data-pitch="C3"]'))
    expect(says()).toBe('Second space: C (doh).')
    expect(heard().at(-1)).toBe(131)
  })

  it('works from the Up and Down buttons, and stops at the ends', () => {
    card({ mode: 'staff', asks: [{ q: 'Tap line 4.', want: 'D5', yes: 'Yes, line 4.' }] })
    tap('↑ Up')
    expect(says()).toBe('Third line: B (ti).')
    expect(screen.getByText('Not yet. Look higher on the staff.')).toBeTruthy()
    tap('↑ Up')
    tap('↑ Up')
    expect(says()).toBe("Fourth line: D (re').")
    expect(screen.getByText('Yes, line 4.')).toBeTruthy()
    for (let i = 0; i < 9; i += 1) tap('↑ Up')
    expect(says()).toBe("Ledger line above the staff: A (la').")
  })
})

const TUNES = [
  { name: 'Up', clef: 'treble', notes: [{ n: 'C4', b: 1 }, { n: 'r', b: 1 }, { n: 'E4', b: 1 }, { n: 'G4', b: 1, w: 'sing' }] },
  { name: 'Low', clef: 'bass', notes: [{ n: 'C3', b: 4 }] },
]
const litNotes = (c) => c.querySelectorAll('[data-lit]').length

describe('live music card: tunes', () => {
  it('plays every note and lights the one that the audio clock is at', () => {
    const { container } = card({ mode: 'tune', tunes: TUNES, labels: 'letters', end: 'Well sung.' })
    expect(screen.getByRole('img', { name: /^Up\. Treble clef, 4 beats in a bar: middle C crotchet, crotchet rest, E crotchet, G crotchet\.$/ })).toBeTruthy()
    expect(screen.getByText('sing')).toBeTruthy()
    tap('Play Up')
    expect(says()).toBe('Playing: Up')
    expect(heard()).toEqual([262, 330, 392])
    expect(litNotes(container)).toBe(0)
    at(0.1)
    expect(litNotes(container)).toBe(1)
    const lit = () => container.querySelector('[data-lit]').getAttribute('cx')
    const first = lit()
    at(0.9) // the rest: no head to light
    expect(litNotes(container)).toBe(0)
    at(1.6)
    expect(lit()).not.toBe(first)
    at(3)
    expect(litNotes(container)).toBe(0)
    expect(says()).toBe('Tap Play to listen.')
    expect(screen.getByRole('button', { name: 'Play Up' })).toBeTruthy()
  })

  it('stops on Stop, when another tune starts, and when the card goes away', () => {
    const { unmount } = card({ mode: 'tune', tunes: TUNES })
    tap('Play Up')
    at(0.1)
    let ends = clock.stopped.length
    tap('Stop Up')
    expect(clock.stopped.length).toBe(ends + 9)
    expect(says()).toBe('Tap Play to listen.')
    tap('Play Up')
    ends = clock.stopped.length
    tap('Play Low')
    expect(clock.stopped.length).toBe(ends + 9 + 3)
    expect(says()).toBe('Playing: Low')
    ends = clock.stopped.length
    unmount()
    expect(clock.stopped.length).toBe(ends + 3)
  })

  it('plays slower on request', () => {
    card({ mode: 'tune', tunes: TUNES })
    const gap = () => { const s = clock.started.filter((n) => n.kind === 'osc'); clock.started = []; return s[3].at - s[0].at }
    tap('Play Up')
    const quick = gap()
    tap('🐢 Slower')
    expect(gap()).toBeGreaterThan(quick * 1.3)
    expect(says()).toBe('Playing: Up')
  })

  it('claps a rhythm on one line', () => {
    const { container } = card({ mode: 'rhythm', tunes: [{ name: 'Quavers', clef: 'none', notes: [{ n: 'x', b: 0.5 }, { n: 'x', b: 0.5 }, { n: 'x', b: 1 }, { n: 'x', b: 2 }] }] })
    expect(container.querySelectorAll('ellipse')).toHaveLength(4)
    tap('Play Quavers')
    expect(clock.started.filter((n) => n.kind === 'noise')).toHaveLength(4)
    expect(heard()).toEqual([])
  })
})

describe('live music card: no sound', () => {
  it('says that the sound is off, keeps working, and turns it on with one tap', () => {
    setMuted(true)
    card({ mode: 'keys' })
    expect(screen.getByText(/The sound is off/)).toBeTruthy()
    tap('G')
    expect(says()).toBe('This is G. Its sol-fa name is so.')
    expect(clock.started).toHaveLength(0)
    tap('Turn the sound on')
    expect(screen.queryByText(/The sound is off/)).toBeNull()
    tap('G')
    expect(heard()).toEqual([392])
  })

  it('does not break on a phone without audio', () => {
    vi.stubGlobal('AudioContext', undefined)
    card({ mode: 'tune', tunes: TUNES })
    expect(screen.getByText(/This phone cannot play the sounds/)).toBeTruthy()
  })
})

it('is a reader block the app can save, and reads back unchanged', () => {
  const block = { id: 'ms1', type: 'musiclab', mode: 'tune', clef: 'treble', labels: 'solfa', title: 'Sing', lead: '', end: '', asks: [], tunes: TUNES, replaces: ['img1'] }
  expect(studyBlocksWriteSchema.safeParse([block]).success).toBe(true)
  expect(coerceStudyBlocks([block])).toEqual([block])
  expect(studyBlocksWriteSchema.safeParse([{ ...block, tunes: [{ ...TUNES[0], clef: 'bass' }] }]).success).toBe(false)
  expect(isReaderNote([block])).toBe(true)
})
