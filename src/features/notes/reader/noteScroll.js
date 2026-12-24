/**
 * Moving around inside a note. A learner who turned motion off on their device
 * goes straight there; everybody else sees the page slide. Each heading leaves
 * room for the bar at the top (`scroll-margin-top` in reader.css).
 */
export function scrollBehavior() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    ? 'auto' : 'smooth'
}

/**
 * Bring a heading to the top and put the keyboard and screen reader there too,
 * so the next Tab carries on from what the learner is looking at.
 * @returns {boolean} whether the heading is on the page
 */
export function goToHeading(id) {
  const heading = typeof document !== 'undefined' ? document.getElementById(id) : null
  if (!heading) return false
  heading.setAttribute('tabindex', '-1')
  heading.focus?.({ preventScroll: true })
  heading.scrollIntoView?.({ behavior: scrollBehavior(), block: 'start' })
  return true
}
