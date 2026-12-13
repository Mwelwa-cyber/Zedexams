/**
 * Bottom edge of whatever fixed/sticky chrome already covers the top of the
 * window (the admin top bar on desktop, the mobile header on a phone). The
 * jump strip and the paper panel pin themselves just below it. Measured
 * rather than hard-coded so neither needs to know which shell it is mounted
 * in. `self` (and anything inside it) is never counted.
 */
export function measureTopChrome(self) {
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') return 0
  let bottom = 0
  const xs = [window.innerWidth / 2, window.innerWidth - 24]
  xs.forEach(x => {
    document.elementsFromPoint(x, 1).forEach(el => {
      if (!el || el === self || (self && self.contains(el))) return
      const position = window.getComputedStyle(el).position
      if (position !== 'fixed' && position !== 'sticky') return
      const rect = el.getBoundingClientRect()
      // Only chrome that hugs the top edge; a full-screen overlay is not a header.
      if (rect.top > 1 || rect.height > window.innerHeight / 2) return
      bottom = Math.max(bottom, rect.bottom)
    })
  })
  return Math.round(bottom)
}
