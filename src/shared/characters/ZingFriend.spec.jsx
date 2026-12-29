/** Zing stands there at once, never holds a quiz up, and moves only where it is welcome. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'

const zing = { play: vi.fn(), pause: vi.fn(), leave: vi.fn(), destroy: vi.fn() }
const createZing = vi.fn(async () => zing)
vi.mock('./zing/zingPlayer.js', () => ({ createZing: (...args) => createZing(...args) }))
let dataSaver = false
vi.mock('../../contexts/DataSaverContext', () => ({ useDataSaver: () => ({ dataSaver }) }))

import ZingFriend from './ZingFriend'

let watchers
let idle
let quietMotion
beforeEach(() => {
  vi.clearAllMocks()
  watchers = []
  idle = []
  dataSaver = false
  quietMotion = false
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb) { this.cb = cb; watchers.push(this) }
    observe() {}
    disconnect() {}
    see(ratio) { act(() => this.cb([{ isIntersecting: ratio > 0, intersectionRatio: ratio }])) }
  })
  vi.stubGlobal('requestIdleCallback', (cb) => { idle.push(cb); return idle.length })
  vi.stubGlobal('cancelIdleCallback', () => {})
  vi.stubGlobal('matchMedia', (query) => ({ matches: quietMotion && /reduced-motion/.test(query) }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete navigator.connection })

const box = () => document.querySelector('.zing-friend')
const picture = () => box().querySelector('img')?.getAttribute('src')
async function comeNear() {
  act(() => { idle.splice(0).forEach((cb) => cb()) })
  watchers[0].see(0.01)
  await act(async () => {})
}

describe('ZingFriend', () => {
  it('is a still picture at once, and then the moving Zing', async () => {
    render(<ZingFriend act="right" />)
    expect(picture()).toBe('/images/characters/friends/zing-start.webp')
    expect(box()).toHaveAttribute('aria-hidden', 'true')
    await comeNear()
    await waitFor(() => expect(picture()).toBeUndefined())
    expect(createZing).toHaveBeenCalledWith(expect.any(HTMLElement), 'right')
    watchers[1].see(1)
    expect(zing.play).toHaveBeenCalledTimes(1)
    watchers[1].see(0)
    expect(zing.leave).toHaveBeenCalledTimes(1)
  })

  it('moves only the first time beside a question', async () => {
    render(<ZingFriend act="ready" once />)
    await comeNear()
    await waitFor(() => expect(watchers).toHaveLength(2))
    watchers[1].see(1)
    watchers[1].see(0)
    expect(zing.play).toHaveBeenCalledTimes(1)
    expect(zing.leave).not.toHaveBeenCalled()
  })

  it.each([
    ['reduced motion', () => { quietMotion = true }],
    ['the phone saving data', () => { navigator.connection = { saveData: true } }],
    ['a very slow link', () => { navigator.connection = { effectiveType: '2g' } }],
    ['ZedExams saving data', () => { dataSaver = true }],
  ])('is one picture of the moment, and nothing more is fetched: %s', async (_name, set) => {
    set()
    render(<ZingFriend act="again" />)
    expect(picture()).toBe('/images/characters/friends/zing-again.webp')
    await comeNear()
    expect(createZing).not.toHaveBeenCalled()
  })

  it('stays the still picture when the moving one cannot be fetched', async () => {
    createZing.mockRejectedValueOnce(new Error('offline'))
    render(<ZingFriend act="right" />)
    await comeNear()
    expect(picture()).toBe('/images/characters/friends/zing-start.webp')
  })

  it('tidies up when it goes', async () => {
    const { unmount } = render(<ZingFriend act="timed" />)
    await comeNear()
    await waitFor(() => expect(watchers).toHaveLength(2))
    unmount()
    expect(zing.destroy).toHaveBeenCalledTimes(1)
  })
})
