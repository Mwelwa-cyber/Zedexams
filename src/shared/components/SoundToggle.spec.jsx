import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'

/**
 * The quiz speaker button and the sounds behind it.
 *
 * A fake AudioContext counts the notes started, so "a sound played" and "the
 * mute held" are both observable without real audio.
 */
let oscillatorsStarted = 0
let resumeCalls = 0
class FakeAudioContext {
  constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {} }
  resume() { resumeCalls += 1; this.state = 'running'; return Promise.resolve() }
  createOscillator() {
    return {
      type: 'sine',
      frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect(node) { return node },
      start() { oscillatorsStarted += 1 },
      stop() {},
    }
  }
  createGain() {
    return {
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect(node) { return node },
    }
  }
}

async function freshModules() {
  vi.resetModules()
  const sfx = await import('../../utils/soundEffects')
  const { default: SoundToggle } = await import('./SoundToggle')
  return { sfx, SoundToggle }
}

describe('quiz sounds', () => {
  beforeEach(() => {
    oscillatorsStarted = 0
    resumeCalls = 0
    localStorage.clear()
    window.AudioContext = FakeAudioContext
  })
  afterEach(() => {
    cleanup()
    delete window.AudioContext
  })

  it('plays the chime, boop boop and finish cheer as Web Audio notes', async () => {
    const { sfx } = await freshModules()
    sfx.playRight()
    expect(oscillatorsStarted).toBe(sfx.QUIZ_CUES.right.length)
    sfx.playWrong()
    expect(oscillatorsStarted).toBe(sfx.QUIZ_CUES.right.length + sfx.QUIZ_CUES.wrong.length)
    sfx.playCheer()
    expect(oscillatorsStarted).toBe(
      sfx.QUIZ_CUES.right.length + sfx.QUIZ_CUES.wrong.length + sfx.QUIZ_CUES.cheer.length,
    )
  })

  it('has every sample sound, each one short', async () => {
    const { sfx } = await freshModules()
    for (const name of ['right', 'wrong', 'cheer', 'ding', 'sparkle', 'fullmarks', 'kind', 'tap', 'tick', 'timeup', 'slide']) {
      expect(sfx.QUIZ_CUES[name], name).toBeTruthy()
      const end = Math.max(...sfx.QUIZ_CUES[name].map(([, start, dur]) => start + dur))
      expect(end, name).toBeLessThanOrEqual(2)
    }
    sfx.playCue('slide')
    expect(oscillatorsStarted).toBe(1)
    sfx.playCue('no-such-sound')
    expect(oscillatorsStarted).toBe(1)
  })

  it('ends a quiz with the sound its score earns, and never fails a set with no mark', async () => {
    const { sfx } = await freshModules()
    expect([100, 99.5, 50, 49.9, 0].map(sfx.finishCue)).toEqual(['fullmarks', 'cheer', 'cheer', 'kind', 'kind'])
    expect([undefined, null, NaN].map(sfx.finishCue)).toEqual(['cheer', 'cheer', 'cheer'])
  })

  it('plays the finish cheer for a pass and Winning run on a full score', async () => {
    const { sfx } = await freshModules()
    sfx.playFinish(80)
    expect(oscillatorsStarted).toBe(sfx.QUIZ_CUES.cheer.length)
    oscillatorsStarted = 0
    sfx.playFinish(100)
    expect(oscillatorsStarted).toBe(sfx.QUIZ_CUES.fullmarks.length)
  })

  it('sparkles on every third right answer in a row', async () => {
    const { sfx } = await freshModules()
    expect([1, 2, 3, 4, 5, 6, 0, -3, 2.5].map(sfx.streakCue))
      .toEqual([null, null, 'sparkle', null, null, 'sparkle', null, null, null])
  })

  it('ticks in the last 5 seconds of an exam clock and sounds time up at zero', async () => {
    const { sfx } = await freshModules()
    expect([60, 6, 5, 1, 0, -2, NaN].map(sfx.clockCue))
      .toEqual([null, null, 'tick', 'tick', 'timeup', 'timeup', null])
  })

  it('plays nothing while muted', async () => {
    const { sfx } = await freshModules()
    sfx.setMuted(true)
    sfx.playRight()
    sfx.playWrong()
    sfx.playCheer()
    sfx.playCue('ding')
    sfx.playFinish(100)
    expect(oscillatorsStarted).toBe(0)
  })

  it('never throws where the browser has no Web Audio', async () => {
    delete window.AudioContext
    const { sfx } = await freshModules()
    expect(() => { sfx.playRight(); sfx.playWrong(); sfx.playCheer(); sfx.unlockOnFirstTap() }).not.toThrow()
  })

  it('starts the audio on the first tap anywhere on the page', async () => {
    const { sfx } = await freshModules()
    sfx.unlockOnFirstTap()
    fireEvent.click(document.body)
    // At least once: an earlier test's module copy may still be listening too.
    expect(resumeCalls).toBeGreaterThan(0)
  })

  it('the speaker button mutes, remembers it on this device, and chimes when turned back on', async () => {
    const { SoundToggle } = await freshModules()
    render(<SoundToggle />)
    const btn = screen.getByRole('button', { name: 'Mute quiz sounds' })
    expect(btn).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(btn)
    expect(btn).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('zedexams_sfx_muted')).toBe('1')
    expect(oscillatorsStarted).toBe(0)

    // A new screen (fresh mount) reads the remembered choice.
    cleanup()
    render(<SoundToggle />)
    const again = screen.getByRole('button', { name: 'Mute quiz sounds' })
    expect(again).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(again)
    expect(again).toHaveAttribute('aria-pressed', 'false')
    expect(localStorage.getItem('zedexams_sfx_muted')).toBe('0')
    expect(oscillatorsStarted).toBeGreaterThan(0)
  })
})
