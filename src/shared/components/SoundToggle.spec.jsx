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
      frequency: { setValueAtTime() {} },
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

  it('plays nothing while muted', async () => {
    const { sfx } = await freshModules()
    sfx.setMuted(true)
    sfx.playRight()
    sfx.playWrong()
    sfx.playCheer()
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
