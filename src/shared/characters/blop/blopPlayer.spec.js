/** The DOM half: draws Blop once, plays to the end, pauses, and leaves nothing behind. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createBlop } from './blopPlayer.js'
import raw from './blopDrawings.json'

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

describe('createBlop', () => {
  it('plays once, rests, and can play again', async () => {
    const host = document.createElement('span')
    const blop = await createBlop(host, 'page')
    const standing = ink(host)
    expect(standing.length).toBeGreaterThan(1000)
    expect(frames.size).toBe(0)
    blop.play()
    blop.play()
    expect(frames.size).toBe(1)
    pass(500)
    expect(ink(host)).not.toBe(standing)
    pass(1500)
    expect(frames.size).toBe(0)
    blop.play()
    expect(frames.size).toBe(1)
  })

  it('carries on from where it was paused', async () => {
    const host = document.createElement('span')
    const blop = await createBlop(host, 'photo')
    blop.play()
    pass(900)
    blop.pause()
    const halfway = ink(host)
    expect(frames.size).toBe(0)
    clock += 60000
    blop.play()
    expect(ink(host)).toBe(halfway)
    pass(200)
    expect(frames.size).toBe(1)
    blop.destroy()
    expect(frames.size).toBe(0)
    expect(host).toBeEmptyDOMElement()
  })

  it('gives each Blop its own clip names, so two can share a page', async () => {
    const host = document.createElement('span')
    await createBlop(host, 'photo')
    await createBlop(host, 'page')
    const ids = [...host.querySelectorAll('[id]')].map((n) => n.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
