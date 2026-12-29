/** Blop costs the page nothing it is waiting for, and is a still picture where it should be. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'

const blop = { play: vi.fn(), pause: vi.fn(), destroy: vi.fn() }
const createBlop = vi.fn(async () => blop)
vi.mock('./blop/blopPlayer.js', () => ({ createBlop: (...args) => createBlop(...args) }))
let dataSaver = false
vi.mock('../../contexts/DataSaverContext', () => ({ useDataSaver: () => ({ dataSaver }) }))

import BlopFriend from './BlopFriend'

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
    constructor(cb, options) { this.cb = cb; this.options = options; this.on = false; watchers.push(this) }
    observe() { this.on = true }
    disconnect() { this.on = false }
    see(ratio) { act(() => this.cb([{ isIntersecting: ratio > 0, intersectionRatio: ratio }])) }
  })
  vi.stubGlobal('requestIdleCallback', (cb) => { idle.push(cb); return idle.length })
  vi.stubGlobal('cancelIdleCallback', (id) => { idle[id - 1] = () => {} })
  vi.stubGlobal('matchMedia', (query) => ({ matches: quietMotion && /reduced-motion/.test(query) }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete navigator.connection; delete navigator.webdriver })

const goQuiet = () => act(() => { idle.splice(0).forEach((cb) => cb()) })
const picture = () => document.querySelector('.blop-friend img')
async function comeNear() { goQuiet(); watchers[0].see(0.01); await act(async () => {}) }

describe('BlopFriend', () => {
  it('asks for nothing until the page is quiet and its place is near', () => {
    render(<BlopFriend />)
    expect(watchers).toHaveLength(0)
    expect(picture()).toBeNull()
    goQuiet()
    watchers[0].see(0)
    expect(picture()).toBeNull()
    expect(createBlop).not.toHaveBeenCalled()
  })

  it('waits for the page to finish loading first', () => {
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading')
    render(<BlopFriend />)
    expect(idle).toHaveLength(0)
    act(() => { window.dispatchEvent(new Event('load')) })
    expect(idle).toHaveLength(1)
    state.mockRestore()
  })

  it('shows the still picture, then the moving Blop in its place', async () => {
    let ready
    createBlop.mockImplementationOnce(() => new Promise((done) => { ready = () => done(blop) }))
    render(<BlopFriend look="photo" />)
    await comeNear()
    expect(picture()).toHaveAttribute('src', '/images/characters/friends/blop-photo.webp')
    await waitFor(() => expect(createBlop).toHaveBeenCalledWith(expect.any(HTMLElement), 'photo'))
    await act(async () => { ready() })
    expect(picture()).toBeNull()
  })

  it('moves while it is on screen and stops when it is scrolled away', async () => {
    render(<BlopFriend />)
    await comeNear()
    await waitFor(() => expect(watchers).toHaveLength(2))
    watchers[1].see(0.3)
    expect(blop.play).not.toHaveBeenCalled()
    watchers[1].see(1)
    expect(blop.play).toHaveBeenCalledTimes(1)
    blop.pause.mockClear()
    watchers[1].see(0)
    expect(blop.pause).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['reduced motion', () => { quietMotion = true }],
    ['the phone saving data', () => { navigator.connection = { saveData: true } }],
    ['a 2G line', () => { navigator.connection = { effectiveType: 'slow-2g' } }],
    ['ZedExams saving data', () => { dataSaver = true }],
  ])('is a still picture only: %s', async (_name, set) => {
    set()
    render(<BlopFriend />)
    await comeNear()
    expect(picture()).toBeInTheDocument()
    expect(createBlop).not.toHaveBeenCalled()
  })

  it('keeps the still picture when the moving parts do not arrive', async () => {
    createBlop.mockRejectedValueOnce(new Error('offline'))
    render(<BlopFriend />)
    await comeNear()
    await waitFor(() => expect(createBlop).toHaveBeenCalled())
    await act(async () => {})
    expect(picture()).toBeInTheDocument()
  })

  it('is left out of the page picture the build takes', () => {
    Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true })
    render(<BlopFriend />)
    expect(idle).toHaveLength(0)
  })

  it('is decoration to a screen reader, and tidies up when it goes', async () => {
    const { unmount } = render(<BlopFriend className="here" />)
    expect(document.querySelector('.blop-friend.here')).toHaveAttribute('aria-hidden', 'true')
    await comeNear()
    await waitFor(() => expect(watchers).toHaveLength(2))
    unmount()
    expect(blop.destroy).toHaveBeenCalled()
    expect(watchers.some((w) => w.on)).toBe(false)
  })
})
