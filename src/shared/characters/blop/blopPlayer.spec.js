/** The DOM half: Blop greets, answers taps, walks when its place moves, pauses, and leaves nothing behind. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createBlop } from './blopPlayer.js'
import raw from './blopDrawings.json'

const sounds = vi.hoisted(() => ({ playBlopSound: vi.fn(), hushBlop: vi.fn() }))
vi.mock('./blopSounds.js', () => sounds)

let frames
let clock
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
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
async function rested(look = 'photo') {
  const box = document.createElement('span')
  const host = box.appendChild(document.createElement('span'))
  const blop = await createBlop(host, look)
  blop.play()
  pass(3200)
  expect(frames.size).toBe(0)
  return { box, host, blop }
}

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

  it('keeps time on a phone that needs longer than a frame to draw one', async () => {
    const host = document.createElement('span')
    const blop = await createBlop(host, 'page')
    const standing = ink(host)
    blop.play()
    const slowly = (ms) => {
      for (const end = clock + ms; clock < end;) {
        const [[id, cb]] = frames.size ? frames : [[0, () => {}]]
        frames.delete(id)
        const began = clock
        const drawn = began + 40
        performance.now.mockImplementation(() => drawn)
        cb(began)
        clock = drawn
      }
      performance.now.mockImplementation(() => clock)
    }
    slowly(500)
    expect(ink(host)).not.toBe(standing)
    slowly(1600)
    expect(frames.size).toBe(0)
  })

  it('finishes its greeting for someone who taps it at the edge of the screen', async () => {
    const host = document.createElement('span')
    const blop = await createBlop(host, 'photo')
    blop.tap()
    expect(frames.size).toBe(1)
  })

  it('gives each Blop its own clip names, so two can share a page', async () => {
    const host = document.createElement('span')
    await createBlop(host, 'photo')
    await createBlop(host, 'page')
    const ids = [...host.querySelectorAll('[id]')].map((n) => n.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('answers each tap with a move and its sound, and comes back to rest', async () => {
    const { host, blop } = await rested()
    const standing = ink(host)
    for (const sound of ['pop', 'hop', 'giggle']) {
      blop.tap()
      expect(sounds.playBlopSound).toHaveBeenLastCalledWith(sound)
      pass(600)
      expect(ink(host)).not.toBe(standing)
      pass(4000)
      expect(frames.size).toBe(0)
      expect(ink(host)).toBe(standing)
    }
  })

  it('laughs once it has finished its move, for someone who keeps tapping', async () => {
    const { blop } = await rested()
    for (let i = 0; i < 5; i++) { blop.tap(); pass(200) }
    expect(sounds.playBlopSound).not.toHaveBeenCalledWith('laugh')
    pass(900)
    expect(sounds.playBlopSound).toHaveBeenLastCalledWith('laugh')
  })

  it('goes quiet and forgets the taps when it is scrolled away', async () => {
    const { blop } = await rested()
    blop.tap()
    pass(200)
    blop.pause()
    expect(sounds.hushBlop).toHaveBeenCalled()
    expect(frames.size).toBe(0)
  })

  it('turns the quiz sounds off and on', async () => {
    const { blop } = await rested()
    expect(blop.toggleMute()).toBe(true)
    expect(localStorage.getItem('zedexams_sfx_muted')).toBe('1')
    expect(blop.isMuted()).toBe(true)
    expect(blop.toggleMute()).toBe(false)
  })

  describe('when its place has moved', () => {
    const from = () => [1.2, 0.2]

    it('leaves, walks in from the right, and waves', async () => {
      const { box, host, blop } = await rested()
      const walking = blop.walkIn(from)
      expect(box.style.visibility).toBe('hidden')
      blop.tap()
      await walking
      expect(box.style.visibility).toBe('')
      expect(box.style.transform).toBe('translate(120%, 20%)')
      expect(host.querySelectorAll('svg')).toHaveLength(2)
      expect(host.firstElementChild.style.visibility).toBe('hidden')
      pass(1500)
      expect(Number(box.style.transform.match(/translate\(([\d.]+)%/)[1])).toBeLessThan(90)
      pass(2200)
      expect(box.style.transform).toBe('')
      expect(host.firstElementChild.style.visibility).toBe('')
      expect(frames.size).toBe(1)
      pass(3000)
      expect(frames.size).toBe(0)
    })

    it('waits where the walk begins until it is on screen', async () => {
      const { box, blop } = await rested()
      const walking = blop.walkIn(from)
      blop.pause()
      await walking
      expect(frames.size).toBe(0)
      expect(box.style.transform).toBe('translate(120%, 20%)')
      blop.play()
      expect(frames.size).toBe(1)
    })

    it('starts again from the new place when it is turned twice', async () => {
      const { box, host, blop } = await rested()
      const first = blop.walkIn(from)
      const second = blop.walkIn(() => [0.8, 0.1])
      await Promise.all([first, second])
      expect(box.style.transform).toBe('translate(80%, 10%)')
      expect(host.querySelectorAll('svg')).toHaveLength(2)
      blop.destroy()
      expect(box.style.transform).toBe('')
      expect(frames.size).toBe(0)
    })
  })
})
