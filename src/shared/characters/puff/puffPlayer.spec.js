/** The DOM half: Puff moves once and rests, pauses, or stays one picture. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createPuff } from './puffPlayer.js'

let frames
let clock
beforeEach(() => {
  frames = new Map()
  clock = 0
  let id = 0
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
const drawn = (host) => [...host.querySelectorAll('path')].map((p) => p.getAttribute('d')).join()

describe('createPuff', () => {
  it('moves once, then keeps still while it stays on the screen', () => {
    const host = document.createElement('span')
    const puff = createPuff(host, 'remember')
    const start = drawn(host)
    expect(frames.size).toBe(0)
    puff.play()
    puff.play()
    expect(frames.size).toBe(1)
    pass(700)
    expect(drawn(host)).not.toBe(start)
    pass(1800)
    expect(frames.size).toBe(0)
    const rest = drawn(host)
    puff.play()
    pass(500)
    expect(frames.size).toBe(0)
    expect(drawn(host)).toBe(rest)
  })

  it('moves again each time it comes back on the screen', () => {
    const host = document.createElement('span')
    const puff = createPuff(host, 'remember')
    const start = drawn(host)
    puff.play()
    pass(2500)
    for (let visit = 0; visit < 2; visit++) {
      puff.pause()
      puff.leave()
      expect(drawn(host)).toBe(start)
      expect(frames.size).toBe(0)
      puff.play()
      pass(700)
      expect(drawn(host)).not.toBe(start)
      expect(frames.size).toBe(1)
    }
  })

  it('carries on from where it was paused', () => {
    const host = document.createElement('span')
    const puff = createPuff(host, 'ponder')
    puff.play()
    pass(900)
    puff.pause()
    const held = drawn(host)
    clock += 60_000
    puff.play()
    pass(16)
    expect(drawn(host)).not.toBe(held)
    pass(1000)
    expect(frames.size).toBe(1)
  })

  it('as a still picture it shows what the act is about and never moves', () => {
    const [still, moving] = [document.createElement('span'), document.createElement('span')]
    const puff = createPuff(still, 'key', { still: true })
    createPuff(moving, 'key')
    expect(drawn(still)).not.toBe(drawn(moving))
    puff.play()
    const picture = drawn(still)
    puff.leave()
    expect(drawn(still)).toBe(picture)
    expect(frames.size).toBe(0)
  })

  it('keeps two Puffs on one page apart, and leaves nothing behind', () => {
    const host = document.createElement('div')
    const one = createPuff(host, 'example')
    const two = createPuff(host, 'example')
    const ids = [...host.querySelectorAll('clipPath')].map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    one.play()
    one.destroy()
    two.destroy()
    expect(frames.size).toBe(0)
    expect(host).toBeEmptyDOMElement()
  })
})
