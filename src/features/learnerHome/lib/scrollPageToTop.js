// Smooth, unless the learner asked the system for less motion. The plain
// two-argument call is the fallback for WebViews that refuse the options form.
export default function scrollPageToTop() {
  let reduce = false
  try {
    reduce = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  } catch { /* treat as no preference */ }
  try {
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  } catch {
    window.scrollTo(0, 0)
  }
}
