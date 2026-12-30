/**
 * Puts the light on the place Blop is talking about and, on a computer, Blop
 * beside it. Drawn straight into the page: it follows every scroll.
 */
const WIDE = '(min-width: 1000px)'

export function followLight({ panel, spot, place, kind, calm }) {
  const wide = window.matchMedia?.(WIDE)
  const isWide = () => Boolean(wide?.matches)
  const lit = () => (place ? document.querySelector(place) : null)
  const inMenu = (el) => Boolean(el.closest('.lhx-nav'))
  // The menu hides while a child scrolls down. Blop is about to show it.
  const root = document.documentElement
  if (place) root.classList.add('blop-shows')
  const topOf = () => Math.max(0, document.querySelector('.lhx .lhx-topbar')?.getBoundingClientRect().bottom ?? 0) + 6

  function settle() {
    const el = lit()
    if (el) {
      const r = el.getBoundingClientRect()
      const pad = 6
      const menu = inMenu(el)
      const top = Math.max(r.top - pad, menu ? 0 : topOf() - 2)
      const low = isWide() || menu ? window.innerHeight - 4 : panel.getBoundingClientRect().top - 6
      const left = Math.max(4, r.left - pad)
      Object.assign(spot.style, {
        left: `${left}px`, top: `${top}px`,
        width: `${Math.min(r.right + pad, window.innerWidth - 4) - left}px`,
        height: `${Math.max(30, Math.min(r.bottom + pad, low) - top)}px`,
      })
    }
    if (!isWide()) { panel.style.left = ''; panel.style.top = ''; return }
    const { offsetWidth: w, offsetHeight: h } = panel
    const side = document.querySelector('.lhx .lhx-nav')?.getBoundingClientRect().right ?? 0
    const within = (v, a, b) => Math.max(a, Math.min(v, b))
    let x = side + (window.innerWidth - side - w) / 2
    let y = (window.innerHeight - h) / 2
    if (el) {
      const r = el.getBoundingClientRect()
      if (inMenu(el)) { x = r.right + 26; y = r.top + r.height / 2 - 78 } else {
        x = r.left + r.width / 2 - w / 2
        y = r.bottom + 20 + h < window.innerHeight ? r.bottom + 20 : r.top - h - 20
      }
    } else if (['brief', 'help'].includes(kind)) { x = window.innerWidth; y = window.innerHeight }
    panel.style.left = `${within(x, side + 16, window.innerWidth - w - 24)}px`
    panel.style.top = `${within(y, 12, window.innerHeight - h - 20)}px`
  }

  const el = lit()
  if (el && inMenu(el)) el.scrollIntoView?.({ block: 'nearest' })
  else if (el) {
    // In the middle of what is free above Blop's words. On a computer the words come under it, so there has to be room for them.
    const r = el.getBoundingClientRect()
    const low = isWide() ? window.innerHeight : panel.getBoundingClientRect().top
    const free = low - topOf()
    const above = isWide() ? Math.min((free - r.height) / 3.2, free - r.height - panel.offsetHeight - 50) : (free - r.height) / 2
    window.scrollTo?.({ top: Math.max(0, window.scrollY + r.top - topOf() - Math.max(10, above)), behavior: calm ? 'auto' : 'smooth' })
  }
  settle()
  window.addEventListener('scroll', settle, { passive: true })
  window.addEventListener('resize', settle)
  wide?.addEventListener?.('change', settle)
  const watcher = window.ResizeObserver ? new ResizeObserver(settle) : null
  watcher?.observe(panel)
  // The menu slides back in, and Home may still be growing above the place.
  const later = [250, 600, 1200].map((ms) => setTimeout(settle, ms))
  return () => {
    root.classList.remove('blop-shows')
    window.removeEventListener('scroll', settle)
    window.removeEventListener('resize', settle)
    wide?.removeEventListener?.('change', settle)
    watcher?.disconnect()
    later.forEach(clearTimeout)
  }
}
