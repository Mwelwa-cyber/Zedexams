/**
 * The light, measured on the page.
 *
 * It is never drawn on its way to a thing: while the page moves it is 'coming',
 * and it opens when the thing stands still in full view. After that it is
 * measured again for every picture, so it stays on its thing whatever moves the
 * page: a finger, the keyboard, the phone's own bars, words that come in late.
 * When its thing is out of sight the light is off, never on what is there instead.
 * When Puff's own panel is in the way and stays there, the panel goes to the top (data-up).
 */
const STILL = 100 // how long the thing has to stand still, in milliseconds
const LONGEST = 1500 // on a page that never stands still
const BARS = '.tdv2m-header, .tdv2-header'

/** The nearest thing round it that scrolls: a dialog, a panel, or the page. */
function scrollerOf(el) {
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    if (box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY)) return box
  }
  return window
}

/** Where a thing can be seen: under the bar at the top, and clear of Puff's own panel. */
function free(el, r, panel) {
  const bar = el.closest(`${BARS}, [aria-modal=true]`) ? null : [...document.querySelectorAll(BARS)].find((b) => b.offsetHeight)
  let top = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0
  let low = window.innerHeight
  const p = panel?.offsetHeight ? panel.getBoundingClientRect() : null
  if (p && r.left < p.right && r.right > p.left) { if ('up' in panel.dataset) top = Math.max(top, p.bottom); else low = p.top }
  return [top + 4, low - 6]
}

export function createLamp({ now = () => performance.now(), calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } = {}) {
  let el = null
  let was = ''
  let moved = 0 // when it last moved
  let from = 0 // when the light was sent to it
  let coming = false
  let tries = 0
  let left = false // the teacher moves the page now: Puff leaves it where it is

  function bringIn(r, top, low, behavior) {
    // The bar at the bottom and the menu beside the page do not scroll with it.
    if (el.closest('[data-tour="nav"]')) return
    const room = low - top
    const by = r.top - top - Math.max(8, Math.min(room * 0.2, (room - r.height) / 2))
    scrollerOf(el).scrollBy({ top: by, behavior })
  }

  return {
    /** The teacher took hold of the page. */
    letGo() { left = true },
    /** The box to light now, or null, or 'coming'. */
    look(next, panel) {
      const time = now()
      if (!next?.isConnected) { el = null; return null }
      const r = next.getBoundingClientRect()
      const [top, low] = free(next, r, panel)
      const whole = (r.top - 5 >= top - 1 && r.bottom + 5 <= low + 1) || (r.height > low - top - 20 && r.top < low - 60 && r.bottom > top + 60)
      if (next !== el) {
        el = next; was = ''; moved = time; from = time; coming = true; tries = 0; left = false
        if (!whole) bringIn(r, top, low, calm() ? 'instant' : 'smooth')
      }
      const is = [r.left, r.top, r.width, r.height].map(Math.round).join()
      if (is !== was) { was = is; moved = time }
      const still = time - moved > STILL
      if (still && !whole && !left && tries < 3) {
        tries += 1; coming = true; moved = time
        // A bar that stays at the bottom of the window does not come out by scrolling: Puff goes to the top.
        if (tries === 2 && panel && (r.bottom > low || 'up' in panel.dataset)) { if ('up' in panel.dataset) delete panel.dataset.up; else panel.dataset.up = '' }
        bringIn(r, top, low, 'instant')
      }
      else if (still || time - from > LONGEST) coming = false
      if (coming) return 'coming'
      const start = Math.max(r.top - 5, top)
      const end = Math.min(r.bottom + 5, low)
      if (end - start < Math.min(r.height + 4, 60)) return null
      const x = Math.max(4, r.left - 5)
      return { left: x, top: start, width: Math.min(r.right + 5, window.innerWidth - 4) - x, height: end - start }
    },
  }
}
