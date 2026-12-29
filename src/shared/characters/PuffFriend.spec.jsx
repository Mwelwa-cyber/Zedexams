/** Puff never holds a note up, never moves its words, and moves only once. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'

const puff = { play: vi.fn(), pause: vi.fn(), leave: vi.fn(), destroy: vi.fn() }
const createPuff = vi.fn(() => puff)
vi.mock('./puff/puffPlayer.js', () => ({ createPuff: (...args) => createPuff(...args) }))
let dataSaver = false
vi.mock('../../contexts/DataSaverContext', () => ({ useDataSaver: () => ({ dataSaver }) }))

import PuffFriend from './PuffFriend'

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
    constructor(cb) { this.cb = cb; this.on = false; watchers.push(this) }
    observe() { this.on = true }
    disconnect() { this.on = false }
    see(ratio) { act(() => this.cb([{ isIntersecting: ratio > 0, intersectionRatio: ratio }])) }
  })
  vi.stubGlobal('requestIdleCallback', (cb) => { idle.push(cb); return idle.length })
  vi.stubGlobal('cancelIdleCallback', () => {})
  vi.stubGlobal('matchMedia', (query) => ({ matches: quietMotion && /reduced-motion/.test(query) }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete navigator.connection })

const box = () => document.querySelector('.puff-friend')
const show = () => render(<PuffFriend act="remember">🧠</PuffFriend>)
async function comeNear() {
  act(() => { idle.splice(0).forEach((cb) => cb()) })
  watchers[0].see(0.01)
  await waitFor(() => expect(createPuff).toHaveBeenCalled())
  await act(async () => {})
}

describe('PuffFriend', () => {
  it('shows the mark until Puff takes its place', async () => {
    show()
    expect(box()).toHaveTextContent('🧠')
    expect(box()).toHaveAttribute('aria-hidden', 'true')
    expect(createPuff).not.toHaveBeenCalled()
    await comeNear()
    expect(createPuff).toHaveBeenCalledWith(expect.any(HTMLElement), 'remember', { still: false })
    expect(box()).toHaveClass('is-here')
    expect(box()).not.toHaveTextContent('🧠')
  })

  it('moves on screen, and stops when it is scrolled away', async () => {
    show()
    await comeNear()
    watchers[1].see(1)
    expect(puff.play).toHaveBeenCalledTimes(1)
    watchers[1].see(0.3)
    expect(puff.pause).toHaveBeenCalled()
    expect(puff.leave).not.toHaveBeenCalled()
    watchers[1].see(0)
    expect(puff.leave).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['reduced motion', () => { quietMotion = true }],
    ['the phone saving data', () => { navigator.connection = { saveData: true } }],
    ['ZedExams saving data', () => { dataSaver = true }],
  ])('is a still picture only: %s', async (_name, set) => {
    set()
    show()
    await comeNear()
    expect(createPuff).toHaveBeenCalledWith(expect.any(HTMLElement), 'remember', { still: true })
    expect(watchers).toHaveLength(1)
  })

  it('keeps the mark when Puff cannot be drawn', async () => {
    createPuff.mockImplementationOnce(() => { throw new Error('offline') })
    show()
    await comeNear()
    expect(box()).toHaveTextContent('🧠')
  })

  it('tidies up when it goes', async () => {
    const { unmount } = show()
    await comeNear()
    unmount()
    expect(puff.destroy).toHaveBeenCalled()
    expect(watchers.some((w) => w.on)).toBe(false)
  })
})
