/** Blop's sounds: small, one at a time, and silent when the sounds are off. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

let made
const param = () => ({
  value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn(),
  exponentialRampToValueAtTime: vi.fn((v) => { if (!(v > 0)) throw new Error(`cannot slide to ${v}`) }),
})
class FakeAudio {
  constructor() { made.audio.push(this); this.currentTime = 1; this.state = 'suspended'; this.destination = {}; this.resume = vi.fn(async () => {}) }
  createGain() { const g = { gain: param(), connect: vi.fn() }; made.gains.push(g); return g }
  createBiquadFilter() { return { frequency: param(), connect: vi.fn() } }
  createOscillator() { const o = { frequency: param(), connect: vi.fn(), start: vi.fn(), stop: vi.fn() }; made.tones.push(o); return o }
}
let play
let hush
let SOUNDS
beforeEach(async () => {
  vi.resetModules()
  localStorage.clear()
  made = { audio: [], gains: [], tones: [] }
  vi.stubGlobal('AudioContext', FakeAudio)
  ;({ playBlopSound: play, hushBlop: hush, BLOP_SOUNDS: SOUNDS } = await import('./blopSounds.js'))
})
afterEach(() => vi.unstubAllGlobals())

describe('Blop sounds', () => {
  it.each(['pop', 'hop', 'giggle', 'laugh'])('%s plays every note, softly and for a moment', (name) => {
    play(name)
    expect(made.tones).toHaveLength(SOUNDS[name].length)
    expect(made.audio[0].resume).toHaveBeenCalled()
    for (const { at, lasts, loud } of SOUNDS[name]) {
      expect(at + lasts).toBeLessThan(1.3)
      expect(loud).toBeLessThanOrEqual(0.22)
    }
  })

  it('starts the next sound by stopping the one before, on one audio line', () => {
    play('laugh')
    const first = made.gains[0]
    play('pop')
    expect(first.gain.setTargetAtTime).toHaveBeenCalledWith(0, expect.any(Number), expect.any(Number))
    expect(made.audio).toHaveLength(1)
    hush()
    hush()
  })

  it('makes no sound, and opens no audio, when the learner has turned sounds off', () => {
    localStorage.setItem('zedexams_sfx_muted', '1')
    play('giggle')
    expect(made.audio).toHaveLength(0)
  })

  it('is no trouble in a browser without audio', () => {
    vi.stubGlobal('AudioContext', undefined)
    expect(() => { play('pop'); hush() }).not.toThrow()
  })
})
