import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import CookieConsentBanner from './CookieConsentBanner'
import { getConsent, setConsent, clearConsent } from '../../utils/analyticsConsent'
import { COOKIE_BOX_KEY, SECOND_PAGE } from '../../utils/cookieBoxCore'

const native = vi.hoisted(() => ({ on: false }))
vi.mock('../../utils/runtime', async (original) => ({ ...(await original()), isNativePlatform: () => native.on }))

const box = () => screen.queryByRole('dialog', { name: /cookie consent/i })

function renderBanner() {
  return render(
    <MemoryRouter>
      <CookieConsentBanner />
    </MemoryRouter>,
  )
}

describe('CookieConsentBanner', () => {
  beforeEach(() => {
    clearConsent()
    native.on = false
    // Most of these are about the box itself, so the visit is on its second page.
    sessionStorage.setItem(COOKIE_BOX_KEY, SECOND_PAGE)
  })

  it('links to the public /preferences page, not /profile', () => {
    renderBanner()
    expect(box()).toBeInTheDocument()
    // /profile needs an account, so a signed-out visitor met a login wall.
    const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(links).toEqual(['/preferences'])
  })

  it('records the decision and self-hides once the user accepts', () => {
    renderBanner()
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
    expect(getConsent()).toBe('accepted')
    expect(screen.queryByRole('dialog', { name: /cookie consent/i })).toBeNull()
  })

  it('stays hidden when a decision already exists (decline-by-default honoured)', () => {
    setConsent('declined')
    renderBanner()
    expect(screen.queryByRole('dialog', { name: /cookie consent/i })).toBeNull()
  })

  it('adds its own height to the foot of the page while it shows, and takes it back', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 130 })
    try {
      document.body.style.paddingBottom = '4px'
      renderBanner()
      expect(document.body.style.paddingBottom).toBe('130px')
      fireEvent.click(screen.getByRole('button', { name: 'No' }))
      expect(document.body.style.paddingBottom).toBe('4px')
    } finally {
      rect.mockRestore()
      document.body.style.paddingBottom = ''
    }
  })

  it('gives both answers the same size', () => {
    renderBanner()
    for (const name of ['Yes', 'No']) {
      expect(screen.getByRole('button', { name })).toHaveClass('w-14', 'text-sm')
    }
  })

  /** The owner's rules (26 Dec 2026); the full page list is in cookieBoxCore.test.js. */
  describe('when it comes, on the website', () => {
    beforeEach(() => sessionStorage.clear())

    let go
    function Pages() {
      go = useNavigate()
      return <><button type="button">Papers</button><p>Loading…</p><CookieConsentBanner /></>
    }
    const open = (path) => render(<MemoryRouter initialEntries={[path]}><Pages /></MemoryRouter>)
    const move = (path, options) => act(() => { go(path, options) })
    // A click with no pointerdown before it, as a screen reader sends it.
    const tapAndMove = (path, options) => { fireEvent.click(screen.getByText('Papers')); move(path, options) }

    it('leaves the first page clean and comes on the second', () => {
      open('/')
      expect(box()).toBeNull()
      expect(document.body.style.paddingBottom).toBe('')
      tapAndMove('/papers')
      expect(box()).toBeInTheDocument()
      move('/')
      expect(box()).toBeInTheDocument()
    })

    it('does not count a page that sends people on by itself', () => {
      open('/')
      move('/dashboard', { replace: true })
      expect(box()).toBeNull()
      // An impatient tap on a page still loading is not a choice.
      fireEvent.pointerDown(screen.getByText('Loading…'))
      fireEvent.click(screen.getByText('Loading…'))
      move('/teacher', { replace: true })
      expect(box()).toBeNull()
      // The learner tabs replace too, but after a tap.
      tapAndMove('/notes', { replace: true })
      expect(box()).toBeInTheDocument()
    })

    it('stays away in a quiz and comes back after it', () => {
      open('/papers')
      tapAndMove('/papers/p1/quiz')
      expect(box()).toBeNull()
      move('/papers/p1')
      expect(box()).toBeInTheDocument()
    })

    it('remembers the first page across a full page load', () => {
      open('/')
      cleanup()
      open('/')
      // A refresh, then the site sends them on: still the first page.
      move('/dashboard', { replace: true })
      expect(box()).toBeNull()
      cleanup()
      open('/pricing')
      expect(box()).toBeInTheDocument()
    })

    it('goes when the question is answered on the preferences page', () => {
      open('/')
      tapAndMove('/papers')
      move('/preferences')
      act(() => setConsent('accepted'))
      move('/papers')
      expect(box()).toBeNull()
    })
  })

  it('goes when the question is answered in another tab', () => {
    renderBanner()
    localStorage.setItem('zedexams:analytics-consent', 'accepted')
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'zedexams:analytics-consent' })) })
    expect(box()).toBeNull()
  })

  it('reads the question out with the answers', () => {
    renderBanner()
    expect(box()).toHaveAccessibleDescription(/can we see which lessons get used/i)
  })

  it('keeps its own timing in the Android app', () => {
    sessionStorage.clear()
    native.on = true
    render(<MemoryRouter initialEntries={['/']}><CookieConsentBanner /></MemoryRouter>)
    expect(box()).toBeNull()
    cleanup()
    render(<MemoryRouter initialEntries={['/dashboard']}><CookieConsentBanner /></MemoryRouter>)
    expect(box()).toBeInTheDocument()
  })

  /**
   * It used to be pinned over the tab bar with 32px controls
   * (LEARNER_UI_AUDIT L-19) — a dialog covering the navigation, with
   * targets under the 44px minimum, in front of a child.
   */
  describe('in front of a child', () => {
    it('gives both controls a 44px target', () => {
      renderBanner()
      for (const name of ['Yes', 'No']) {
        expect(screen.getByRole('button', { name })).toHaveClass('min-h-[44px]')
      }
    })

    /**
     * jsdom folds the `calc()` (76 + 12 → 88) and mangles `env()`, so
     * neither the computed style nor the raw attribute can be compared to
     * a literal. What is asserted is the claim itself: the banner reserves
     * exactly the height of the bar it found, and nothing when there is
     * none.
     */
    const reservedPx = () => {
      const style = screen.getByRole('dialog', { name: /cookie consent/i }).getAttribute('style')
      const px = /calc\((\d+)px/.exec(style || '')
      expect(px, `no calc() padding in "${style}"`).not.toBeNull()
      return Number(px[1])
    }

    function withBar(height, run) {
      const bar = document.createElement('nav')
      bar.className = 'lhx-nav'
      // Every rect is 0 in jsdom, so the height is stubbed. What is under
      // test is that the banner MEASURES the bar, not arithmetic jsdom
      // cannot produce.
      bar.getBoundingClientRect = () => ({ height })
      document.body.appendChild(bar)
      try { return run() } finally { bar.remove() }
    }

    it('lifts clear of a learner tab bar by exactly the bar’s height', () => {
      renderBanner()
      const withoutBar = reservedPx()
      cleanup()

      const withTabBar = withBar(76, () => { renderBanner(); return reservedPx() })
      expect(withTabBar - withoutBar).toBe(76)
    })

    it('does not count the side menu, which is as tall as the screen', () => {
      renderBanner()
      const withoutBar = reservedPx()
      cleanup()
      expect(withBar(window.innerHeight, () => { renderBanner(); return reservedPx() })).toBe(withoutBar)
    })

    it('reserves nothing extra on a page with no bottom bar', () => {
      // The trap this guards: `--lhx-nav-h` is declared unconditionally on
      // :root, so reading the token instead of measuring would float the
      // banner 76px above nothing on every marketing page.
      renderBanner()
      const withoutBar = reservedPx()
      cleanup()

      // A different bar height must move it by that amount too, or the
      // component is returning a constant that happens to look right.
      const withShortBar = withBar(56, () => { renderBanner(); return reservedPx() })
      expect(withShortBar - withoutBar).toBe(56)
    })
  })
})
