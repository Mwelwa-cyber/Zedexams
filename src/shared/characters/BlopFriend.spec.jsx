/** Blop costs the page nothing it is waiting for, and is a still picture where it should be. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

let muted = false
const blop = {
  play: vi.fn(), pause: vi.fn(), destroy: vi.fn(), tap: vi.fn(), walkIn: vi.fn(),
  isMuted: () => muted, toggleMute: vi.fn(() => { muted = !muted; return muted }),
}
const createBlop = vi.fn(async () => blop)
vi.mock('./blop/blopPlayer.js', () => ({ createBlop: (...args) => createBlop(...args) }))
let dataSaver = false
vi.mock('../../contexts/DataSaverContext', () => ({ useDataSaver: () => ({ dataSaver }) }))

import BlopFriend from './BlopFriend'

let watchers
let idle
let quietMotion
let turnTablet
beforeEach(() => {
  vi.clearAllMocks()
  watchers = []
  idle = []
  dataSaver = false
  quietMotion = false
  muted = false
  turnTablet = null
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb, options) { this.cb = cb; this.options = options; this.on = false; watchers.push(this) }
    observe() { this.on = true }
    disconnect() { this.on = false }
    see(ratio) { act(() => this.cb([{ isIntersecting: ratio > 0, intersectionRatio: ratio }])) }
  })
  vi.stubGlobal('requestIdleCallback', (cb) => { idle.push(cb); return idle.length })
  vi.stubGlobal('cancelIdleCallback', (id) => { idle[id - 1] = () => {} })
  vi.stubGlobal('matchMedia', (query) => ({
    matches: quietMotion && /reduced-motion/.test(query),
    addEventListener: (_, cb) => { if (/orientation/.test(query)) turnTablet = () => act(() => cb()) },
    removeEventListener: () => { turnTablet = null },
  }))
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
    expect(screen.queryByRole('button')).toBeNull()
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

  it('answers a tap, and brings up the sound button for a while', async () => {
    render(<BlopFriend />)
    expect(screen.queryByRole('button')).toBeNull()
    await comeNear()
    const friend = await screen.findByRole('button', { name: /^Blop/ })
    expect(screen.queryByRole('button', { name: 'Mute sounds' })).toBeNull()
    vi.useFakeTimers()
    fireEvent.click(friend)
    expect(blop.tap).toHaveBeenCalledTimes(1)
    const speaker = screen.getByRole('button', { name: 'Mute sounds' })
    expect(speaker).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(speaker)
    expect(speaker).toHaveAttribute('aria-pressed', 'true')
    act(() => { vi.advanceTimersByTime(5000) })
    fireEvent.click(friend)
    act(() => { vi.advanceTimersByTime(5000) })
    expect(screen.getByRole('button', { name: 'Mute sounds' })).toHaveAttribute('aria-pressed', 'true')
    act(() => { vi.advanceTimersByTime(2000) })
    expect(screen.queryByRole('button', { name: 'Mute sounds' })).toBeNull()
    vi.useRealTimers()
  })

  it('walks to its new place in the photo when the tablet is turned', async () => {
    render(<BlopFriend look="photo" />)
    await comeNear()
    await waitFor(() => expect(watchers).toHaveLength(2))
    expect(blop.walkIn).not.toHaveBeenCalled()
    turnTablet()
    expect(blop.walkIn).toHaveBeenCalledTimes(1)
    expect(blop.walkIn.mock.calls[0][0]()).toEqual([0.78, 0.125])
  })

  it('walks in when turning the tablet is what brought it on screen', async () => {
    render(<BlopFriend look="photo" />)
    turnTablet()
    await comeNear()
    await waitFor(() => expect(blop.walkIn).toHaveBeenCalledTimes(1))
  })

  it('stays where it is on any other page', async () => {
    render(<BlopFriend />)
    await comeNear()
    expect(turnTablet).toBeNull()
  })

  it('is one named button to a screen reader, and tidies up when it goes', async () => {
    const { unmount } = render(<BlopFriend className="here" />)
    expect(document.querySelector('.blop-friend.here .blop-friend-stage')).toHaveAttribute('aria-hidden', 'true')
    await comeNear()
    await waitFor(() => expect(watchers).toHaveLength(2))
    unmount()
    expect(blop.destroy).toHaveBeenCalled()
    expect(watchers.some((w) => w.on)).toBe(false)
  })
})
