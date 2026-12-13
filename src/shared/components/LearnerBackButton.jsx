import { Link } from 'react-router-dom'

/**
 * LearnerBackButton — the one back button on learner pages (2026-12).
 *
 * A pill with a bold arrow and the words "Back to <page>", at least 48px
 * tall, so the arrow AND the words are one tap target. It replaced the
 * 40px `.lhx-back-btn` box with a thin "‹" glyph, whose label beside it
 * was small grey text that could not be tapped.
 *
 * The label names where the button goes, so it changes page by page
 * ("Back to Notes", "Back to Games", "Back to Home"). Where it goes is
 * still the page's own business: pass `onClick` (normally `useGoUp` /
 * `useGoBack` from shared/hooks/useGoBack.js, which keep history honest)
 * or, for a plain link, `to`.
 *
 * Inside `.lhx-back-row` the pill sits on its own line above the page
 * title (see `.lhx-back-pill` in learnerTheme.css), so a long
 * "Back to My Progress" never squeezes the title beside it.
 */
function BackArrow() {
  return (
    <svg
      className="lhx-back-pill-ic"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M19 12H5M11 5l-7 7 7 7" />
    </svg>
  )
}

export default function LearnerBackButton({ label = 'Back', onClick, to, className = '', ...rest }) {
  const cls = `lhx-back-pill${className ? ` ${className}` : ''}`
  // The label is also the aria-label, so the accessible name stays exactly
  // what the old icon-only button announced.
  const a11y = { 'aria-label': label, ...rest }
  if (to) {
    return (
      <Link to={to} className={cls} onClick={onClick} {...a11y}>
        <BackArrow />
        <span>{label}</span>
      </Link>
    )
  }
  return (
    <button type="button" className={cls} onClick={onClick} {...a11y}>
      <BackArrow />
      <span>{label}</span>
    </button>
  )
}
