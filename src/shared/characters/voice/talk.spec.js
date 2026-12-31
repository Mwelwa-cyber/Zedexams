import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const device = vi.hoisted(() => ({ usable: true }))
vi.mock('../../../utils/deviceVoice.js', () => ({ deviceVoiceUsable: () => device.usable }))
vi.mock('../../../utils/soundEffects.js', () => ({ isMuted: () => false }))
const { createTalk } = await import('./talk.js')

/** A phone's sound: it plays only what a tap has started once (as Safari on an iPad does). */
let tap = false
let players = []
class Sound {
  constructor() { this.src = ''; this.open = false; this.currentTime = 0; this.played = []; players.push(this) }
  play() {
    if (tap) this.open = true
    if (!this.open) return Promise.reject(Object.assign(new Error('press first'), { name: 'NotAllowedError' }))
    this.played.push(this.src)
    if (!this.src.startsWith('data:')) this.onplaying?.()
    return Promise.resolve()
  }
  pause() {}
  removeAttribute() {}
}
const press = (what) => { tap = true; what(); tap = false }
const pass = (ms) => vi.advanceTimersByTimeAsync(ms)

let pack
let spoken
const find = (who, key) => (pack ? { mouth: 'aaaa', get coming() { return pack.coming }, url: () => pack.url && `${pack.url}#${key}` } : null)
const make = (options) => {
  const told = []
  const tell = Object.fromEntries(['noVoice', 'blocked', 'late', 'heard', 'unheard'].filter((n) => n in options).map((n) => [n, () => told.push(n)]))
  return { told, talk: createTalk({ find, coming: options.listComing }, { ...tell, patience: options.patience }) }
}
const PUFF = { noVoice: 1, blocked: 1, late: 1, heard: 1, unheard: 1, patience: 15000 }

beforeEach(() => {
  vi.useFakeTimers()
  players = []; pack = { coming: true, url: null }; spoken = []; device.usable = true
  window.Audio = Sound
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text } }
  window.speechSynthesis = { getVoices: () => [], cancel() {}, speak(u) { spoken.push(u) } } // never starts, as on an iPad after a wait
})
afterEach(() => vi.useRealTimers())

describe('a line whose recording is still on its way', () => {
  it('waits, says so, and is heard once the recording is in, though the tap is long over', async () => {
    const { talk, told } = make(PUFF)
    press(() => talk.speak('puff', 'I’m here.'))
    await pass(9000)
    expect(told).toEqual(['late'])
    expect(spoken).toEqual([])
    expect(talk.isTalking()).toBe(true)
    pack.url = 'blob:guide'
    await pass(200)
    expect(players).toHaveLength(1)
    expect(players[0].played.at(-1)).toBe('blob:guide#im here')
    expect(told).toEqual(['late', 'heard'])
  })
  it('never says that the device has no voice while the recording may still come', async () => {
    const { talk, told } = make(PUFF)
    press(() => talk.speak('puff', 'I’m here.'))
    await pass(20000)
    expect(told).toEqual(['late', 'unheard'])
    expect(talk.isTalking()).toBe(false)
  })
  it('says so when it did not come and nothing can read it, each time, until something is heard', async () => {
    const { talk, told } = make(PUFF)
    device.usable = false
    pack.coming = false
    press(() => talk.speak('puff', 'I’m here.'))
    expect(told).toEqual(['unheard', 'noVoice'])
    pack.url = 'blob:guide'
    press(() => talk.speak('puff', 'I’m here.'))
    expect(told).toEqual(['unheard', 'noVoice', 'heard'])
    pack.url = null
    press(() => talk.speak('puff', 'I’m here.'))
    expect(told.at(-1)).toBe('noVoice')
  })
  it('waits for the list of the recordings too', async () => {
    const list = pack
    pack = null
    let coming = true
    const { talk, told } = make({ ...PUFF, listComing: () => coming })
    press(() => talk.speak('puff', 'This is Home.'))
    expect(talk.said()).toBe(0)
    await pass(1000)
    pack = list; coming = false; pack.url = 'blob:home'
    await pass(200)
    expect(players[0].played.at(-1)).toBe('blob:home#this is home')
    expect(told).toEqual(['heard'])
  })
  it('stops waiting when Puff says something else', async () => {
    const { talk, told } = make(PUFF)
    press(() => talk.speak('puff', 'One.'))
    await pass(300)
    press(() => talk.speak('puff', 'Two.'))
    pack.url = 'blob:x'
    await pass(300)
    expect(players[0].played.filter((s) => s.startsWith('blob:'))).toEqual(['blob:x#two'])
    talk.hush()
    expect(told).toEqual(['heard'])
  })
})

describe('the lessons and Blop, who do not wait as long', () => {
  it('have the device read a line after four seconds', async () => {
    const { talk, told } = make({ noVoice: 1, blocked: 1 })
    press(() => talk.speak('blop', 'Hello.'))
    await pass(3900)
    expect(spoken).toHaveLength(0)
    await pass(400)
    expect(spoken).toHaveLength(1)
    spoken[0].onstart()
    await pass(5000)
    expect(told).toEqual([])
  })
  it('do not say that there is no voice when only this recording is late', async () => {
    const { talk, told } = make({ noVoice: 1, blocked: 1 })
    press(() => talk.speak('blop', 'Hello.'))
    await pass(12000)
    expect(told).toEqual([])
    pack.coming = false
    press(() => talk.speak('blop', 'Hello.'))
    await pass(3000)
    press(() => talk.speak('blop', 'Hello.'))
    await pass(3000)
    expect(told).toEqual(['noVoice'])
  })
  it('are told when the browser wants a tap first', async () => {
    const { talk, told } = make({ noVoice: 1, blocked: 1 })
    pack.url = 'blob:x'
    talk.speak('blop', 'Hello.')
    await pass(10)
    expect(told).toEqual(['blocked'])
  })
})

describe('an answer of Puff’s, in its own voice or not at all', () => {
  const OWN = { recorded: true }
  it('is never read by the device, whether there is no recording or it does not play', async () => {
    pack = null
    const { talk, told } = make({ ...PUFF, listComing: () => true })
    press(() => talk.speak('puff', 'Open Assessments.', 0, OWN))
    await pass(20000)
    expect(talk.isRecorded('puff', 'Open Assessments.')).toBe(false)
    expect(told).toEqual([])
    pack = { coming: false, url: 'blob:a' }
    press(() => talk.speak('puff', 'Open Assessments.', 0, OWN))
    players[0].onerror()
    await pass(3000)
    expect(told).toEqual(['heard', 'unheard', 'noVoice'])
    expect(spoken).toEqual([])
  })
  it('plays when it comes long after the press that asked for it', async () => {
    pack = null
    const { talk, told } = make(PUFF)
    press(() => talk.ready())
    await pass(9000)
    pack = { coming: false, url: 'blob:a' }
    talk.speak('puff', 'Open Assessments.', 0, OWN)
    await pass(100)
    expect(told).toEqual(['heard'])
  })
})
