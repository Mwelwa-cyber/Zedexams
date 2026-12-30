/** The DOM half: Zing moves once, can start again, and leaves nothing behind. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createZing } from './zingPlayer.js'
import raw from './zingDrawings.json'

let frames
let clock
beforeEach(() => {
  frames = new Map()
  clock = 0
  let id = 0
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => raw })))
  vi.stubGlobal('requestAnimationFrame', (cb) => { frames.set(++id, cb); return id })
  vi.stubGlobal('cancelAnimationFrame', (n) => { frames.delete(n) })
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
function pass(ms) {
  for (const end = clock + ms; clock < end;) {
    clock += 16
    const due = [...frames.values()]
    frames.clear()
    due.forEach((cb) => cb(clock))
  }
}
const ink = (host) => host.querySelector('svg > path').getAttribute('d')

describe('createZing', () => {
  it('moves once, rests, and moves again only after it has left the screen', async () => {
    const host = document.createElement('span')
    const zing = await createZing(host, 'right')
    const standing = ink(host)
    expect(standing.length).toBeGreaterThan(1000)
    zing.play()
    zing.play()
    expect(frames.size).toBe(1)
    pass(700)
    expect(ink(host)).not.toBe(standing)
    pass(1500)
    expect(frames.size).toBe(0)
    zing.play()
    expect(frames.size).toBe(0)
    zing.leave()
    expect(ink(host)).toBe(standing)
    zing.play()
    expect(frames.size).toBe(1)
    zing.destroy()
    expect(frames.size).toBe(0)
    expect(host.children).toHaveLength(0)
  })

  it('brings up the "go again" card in its hand', async () => {
    const host = document.createElement('span')
    const zing = await createZing(host, 'again')
    const [card, hand] = [...host.querySelectorAll('svg > g')]
    expect(card.querySelector('rect')).not.toBeNull()
    expect(card.getAttribute('transform')).toContain('scale(0)')
    zing.play()
    pass(900)
    for (const part of [card, hand]) expect(part.getAttribute('transform')).not.toContain('scale(0)')
  })

  it('waits, sad, for as long as it takes, then turns to its next move and rests', async () => {
    const host = document.createElement('span')
    const zing = await createZing(host, 'sad', ['glad', 'bye'])
    zing.play()
    pass(20_000)
    expect(frames.size).toBe(1)
    const waiting = ink(host)
    pass(1000)
    expect(ink(host)).not.toBe(waiting)
    zing.turnTo('glad')
    expect(frames.size).toBe(1)
    pass(3000)
    expect(frames.size).toBe(0)
    zing.turnTo('bye')
    expect(frames.size).toBe(1)
    zing.destroy()
    expect(frames.size).toBe(0)
  })
})
