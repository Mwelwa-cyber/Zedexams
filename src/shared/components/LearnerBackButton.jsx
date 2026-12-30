import { Link } from 'react-router-dom'
import { useHomeLink } from '../hooks/useGoBack'
import '../styles/homeButton.css'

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
 * still the page's own business. Normally:
 *
 *   const back = useBackTo('/papers')   // shared/hooks/useGoBack.js
 *   <LearnerBackButton label={back.label} onClick={back.go} />
 *
 * which keeps the words, the place and the phone's own Back button in step.
 * A plain link takes `to`.
 *
 * `short` is what a phone shows in a bar with no room for the whole label. The
 * accessible name stays the whole label.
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

export default function LearnerBackButton({ label = 'Back', short = '', onClick, to, className = '', ...rest }) {
  const cls = `lhx-back-pill${className ? ` ${className}` : ''}`
  // The label is also the aria-label, so the accessible name stays exactly
  // what the old icon-only button announced.
  const a11y = { 'aria-label': label, ...rest }
  const words = short && short !== label
    ? <><span className="lhx-back-pill-full">{label}</span><span className="lhx-back-pill-short">{short}</span></>
    : <span>{label}</span>
  if (to) {
    return (
      <Link to={to} className={cls} onClick={onClick} {...a11y}>
        <BackArrow />
        {words}
      </Link>
    )
  }
  return (
    <button type="button" className={cls} onClick={onClick} {...a11y}>
      <BackArrow />
      {words}
    </button>
  )
}

/**
 * HomeButton: a round house button for a full-screen page that has no menu (a
 * note, a paper, a quiz result). Not for a running quiz or game, where the way
 * out has to ask first.
 *
 *   <HomeButton />           a learner's page
 *   <HomeButton to="/" />    a page open to everyone: "/" opens the right home
 *                            for whoever is looking
 *
 * It brings its own styles, so it works outside the learner shell too.
 */
export function HomeButton({ to = '/dashboard', className = '', ...rest }) {
  const link = useHomeLink(to)
  return (
    <Link {...link} className={`lhx-home-btn${className ? ` ${className}` : ''}`} aria-label="Home" title="Home" {...rest}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M3 11.2 12 4l9 7.2M5.5 9.6V20h13V9.6" /><path d="M10 20v-5.5h4V20" />
      </svg>
    </Link>
  )
}
