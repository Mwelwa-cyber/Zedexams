import { describe, expect, it, vi } from 'vitest'
import { STEADY_MS, WAIT_AT_MOST_MS, WAIT_FOR_CONTENT_MS, pageState, whenFirstPageDrawn } from './firstPageDrawn'

const page = (html) => Object.assign(document.createElement('div'), { innerHTML: html })
const LOADER = '<div class="zed-boot-loader"></div><div>Welcome back</div>'
const OUTLINE = '<nav>Home</nav><div aria-busy="true"></div>'
const HOME = '<nav>Home</nav><h1>Good evening</h1>'

/** Runs one frame every 20 ms; `screen(t)` is what #main holds at that moment. */
function liftsAt(screen, moving = () => false) {
  let t = 0
  let next = null
  const lift = vi.fn()
  whenFirstPageDrawn({
    main: () => page(screen(t)), moving: () => moving(t), lift,
    now: () => t, frame: (fn) => { next = fn; return 1 }, cancel: () => {},
  })
  while (!lift.mock.calls.length && t < 20000) { t += 20; const run = next; next = null; run?.() }
  return t
}

describe('when the opening screen lifts', () => {
  it('knows a loader, a page still waiting and a drawn page apart', () => {
    expect([null, page(''), page(LOADER), page(OUTLINE), page(HOME)].map(pageState))
      .toEqual(['none', 'none', 'none', 'waiting', 'drawn'])
    expect(pageState(page('<div class="zsr">We could not open your account</div>'))).toBe('drawn')
  })

  it('leaves in a moment for a page that is there', () => {
    expect(liftsAt(() => HOME)).toBeLessThanOrEqual(STEADY_MS + 40)
  })

  it('never lifts onto a loader or an empty page', () => {
    expect(liftsAt((t) => (t < 700 ? LOADER : t < 800 ? '' : HOME))).toBeGreaterThanOrEqual(800)
  })

  it('waits while the app is on its way to another page', () => {
    expect(liftsAt(() => HOME, (t) => t < 500)).toBeGreaterThanOrEqual(500)
  })

  it('gives a page that waits for the internet a moment, not longer', () => {
    const at = liftsAt(() => OUTLINE)
    expect(at).toBeGreaterThanOrEqual(WAIT_FOR_CONTENT_MS)
    expect(at).toBeLessThanOrEqual(WAIT_FOR_CONTENT_MS + 100)
  })

  it('never holds anybody longer than the limit', () => {
    expect(liftsAt(() => LOADER)).toBeLessThanOrEqual(WAIT_AT_MOST_MS + 40)
  })
})
