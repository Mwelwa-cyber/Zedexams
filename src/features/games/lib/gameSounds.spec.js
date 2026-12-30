import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

/** The games' right and wrong sounds are the quizzes' own, under the games' mute. */
let played = []
class FakeAudioContext {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {} }
  createOscillator() {
    return {
      type: 'sine',
      frequency: { setValueAtTime(hz) { played.push(hz) }, exponentialRampToValueAtTime() {} },
      connect(node) { return node },
      start() {},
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
  const games = await import('./gameSounds')
  const { QUIZ_CUES } = await import('../../../utils/soundEffects')
  return { games, tones: (name) => QUIZ_CUES[name].map(([hz]) => hz) }
}

describe('game answer sounds', () => {
  beforeEach(() => {
    played = []
    localStorage.clear()
    window.AudioContext = FakeAudioContext
  })
  afterEach(() => { delete window.AudioContext })

  it('are the same as in the quizzes', async () => {
    const { games, tones } = await freshModules()
    games.playCorrect()
    expect(played).toEqual(tones('right'))
    played = []
    games.playWrong()
    expect(played).toEqual(tones('wrong'))
  })

  it('follow the games mute, not the quiz one', async () => {
    const { games } = await freshModules()
    games.toggleMute()
    games.playCorrect()
    games.playWrong()
    expect(played).toEqual([])
    games.toggleMute()
    localStorage.setItem('zedexams_sfx_muted', '1')
    games.playCorrect()
    expect(played.length).toBeGreaterThan(0)
  })

  it('never throw where the browser has no Web Audio', async () => {
    delete window.AudioContext
    const { games } = await freshModules()
    expect(() => { games.playCorrect(); games.playWrong() }).not.toThrow()
  })
})
