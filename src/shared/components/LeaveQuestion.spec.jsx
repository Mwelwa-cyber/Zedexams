/** "Leave this quiz?" with Zing: sad while it asks, never in the way of the answer. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const zing = { play: vi.fn(), turnTo: vi.fn(), destroy: vi.fn() }
const createZing = vi.fn(async () => zing)
vi.mock('../characters/zing/zingPlayer.js', () => ({ createZing: (...args) => createZing(...args) }))
let dataSaver = false
vi.mock('../../contexts/DataSaverContext', () => ({ useDataSaver: () => ({ dataSaver }) }))
let muted = false
vi.mock('../../utils/soundEffects.js', () => ({ isMuted: () => muted }))

import LeaveQuestion from './LeaveQuestion'
import { CRACK } from '../characters/leaveBuzz'

let quietMotion
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  dataSaver = false
  muted = false
  quietMotion = false
  navigator.vibrate = vi.fn(() => true)
  vi.stubGlobal('matchMedia', (query) => ({ matches: quietMotion && /reduced-motion/.test(query) }))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); delete navigator.vibrate })

const onStay = vi.fn()
const onLeave = vi.fn()
const ask = async (props = {}) => {
  const view = render(<LeaveQuestion open title="Leave this quiz?" message="Your answers are saved." onStay={onStay} onLeave={onLeave} {...props} />)
  // The moving Zing arrives.
  await act(async () => { await vi.dynamicImportSettled() })
  return view
}
const press = (name) => fireEvent.click(screen.getByRole('button', { name }))
const pass = (ms) => act(() => { vi.advanceTimersByTime(ms) })

describe('LeaveQuestion', () => {
  it('Zing looks sad and the phone buzzes once, with the page’s own words', async () => {
    await ask()
    const box = screen.getByRole('alertdialog', { name: 'Leave this quiz?' })
    expect(box).toHaveTextContent('Your answers are saved.')
    expect(createZing).toHaveBeenCalledWith(expect.any(HTMLElement), 'sad', ['glad', 'bye'])
    expect(zing.play).toHaveBeenCalledTimes(1)
    expect(navigator.vibrate).toHaveBeenCalledTimes(1)
    expect(navigator.vibrate).toHaveBeenCalledWith(CRACK)
  })

  it('"Keep going": Zing jumps for joy, and then the quiz is back', async () => {
    await ask()
    press('Keep going')
    expect(zing.turnTo).toHaveBeenCalledWith('glad')
    expect(screen.getByRole('alertdialog', { name: 'Yes! Let’s go on' })).toBeInTheDocument()
    expect(onStay).not.toHaveBeenCalled()
    pass(1200)
    expect(onStay).toHaveBeenCalledTimes(1)
    expect(onLeave).not.toHaveBeenCalled()
  })

  it('"Leave": Zing waves, and then they leave, once however often they press', async () => {
    await ask()
    press('Leave')
    press('Leave')
    press('Keep going')
    expect(zing.turnTo.mock.calls).toEqual([['bye']])
    expect(screen.getByRole('alertdialog', { name: 'See you soon!' })).toBeInTheDocument()
    pass(1200)
    expect(onLeave).toHaveBeenCalledTimes(1)
    expect(onStay).not.toHaveBeenCalled()
  })

  it('Escape or Back stays at once, and cuts a goodbye short', async () => {
    await ask()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onStay).toHaveBeenCalledTimes(1)
    press('Leave')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onLeave).toHaveBeenCalledTimes(1)
    pass(2000)
    expect(onLeave).toHaveBeenCalledTimes(1)
  })

  it('nobody waits for a Zing that has not arrived', async () => {
    createZing.mockReturnValueOnce(new Promise(() => {}))
    await ask()
    press('Leave')
    expect(onLeave).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['less movement asked for', () => { quietMotion = true }, false],
    ['saving data', () => { dataSaver = true }, true],
  ])('is one still picture, and answers at once: %s', async (_name, set, buzzes) => {
    set()
    await ask()
    expect(createZing).not.toHaveBeenCalled()
    expect(document.querySelector('.leaving-zing img')).toHaveAttribute('src', '/images/characters/friends/zing-sad.webp')
    expect(navigator.vibrate).toHaveBeenCalledTimes(buzzes ? 1 : 0)
    press('Keep going')
    expect(onStay).toHaveBeenCalledTimes(1)
  })

  it('does not buzz with the sounds switched off, by the quiz’s switch or a game’s own', async () => {
    muted = true
    await ask()
    cleanup()
    muted = false
    await ask({ muted: () => true })
    expect(navigator.vibrate).not.toHaveBeenCalled()
  })

  it('a page may refuse a tap that came too soon', async () => {
    await ask({ mayLeave: () => false })
    press('Leave')
    pass(2000)
    expect(onLeave).not.toHaveBeenCalled()
    expect(zing.turnTo).not.toHaveBeenCalled()
  })

  it('forgets a goodbye when the question goes by itself', async () => {
    const { unmount } = await ask()
    press('Leave')
    unmount()
    pass(2000)
    expect(onLeave).not.toHaveBeenCalled()
    expect(zing.destroy).toHaveBeenCalled()
  })
})
