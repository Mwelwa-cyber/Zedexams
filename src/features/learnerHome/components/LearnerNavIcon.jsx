/**
 * The learner navigation's tab icons, drawn as in the Z-Study mockup
 * (2026-12): line icons whose shapes carry a soft fill in the tab's own
 * colour on the phone bar (Home orange, Papers blue, Notes green, Games
 * purple, Progress pink). The fills are `.zs-nav-fill` paths, so the CSS can
 * drop them in the computer sidebar, where the mockup draws plain lines, and
 * whiten them on the active tab's orange pill.
 *
 * Inline SVG rather than the `LearnerIcon` mask files, because a mask paints
 * one colour and these need two. A tab this file does not know falls back to
 * `LearnerIcon`.
 */
import LearnerIcon from './LearnerIcon'

const PATHS = {
  home: (
    <>
      <path d="M3.5 11.5 12 4l8.5 7.5" />
      <path className="zs-nav-fill" d="M5.5 10v9a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-9" />
      <path d="M10 20.5V15h4v5.5" />
    </>
  ),
  papers: (
    <>
      <path d="M4 7.5V19a2 2 0 0 0 2 2h10.5" />
      <path className="zs-nav-fill" d="M9.5 3H16l4 4v10.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8 17.5v-13A1.5 1.5 0 0 1 9.5 3" />
      <path d="M16 3v4h4" />
      <path d="M11 11h6M11 14.5h4" />
    </>
  ),
  notes: (
    <>
      <path className="zs-nav-fill" d="M13.5 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V11" />
      <path d="M8.5 12.5h4M8.5 16.5h7" />
      <path className="zs-nav-fill" d="M18.6 3.4a1.9 1.9 0 0 1 2.7 2.7l-6.6 6.6-3.4.7.7-3.4z" />
    </>
  ),
  games: (
    <>
      <path className="zs-nav-fill" d="M7 7h10a4.5 4.5 0 0 1 4.5 4.5v2.7a2.3 2.3 0 0 1-4.1 1.4L15.5 14h-7l-1.9 1.6a2.3 2.3 0 0 1-4.1-1.4v-2.7A4.5 4.5 0 0 1 7 7" />
      <path d="M7.5 9.5v3M6 11h3" />
      <circle cx="15.5" cy="12.5" r="1" fill="currentColor" />
      <circle cx="18" cy="10.5" r="1" fill="currentColor" />
    </>
  ),
  progress: (
    <>
      <path d="M3.5 4v15a1.5 1.5 0 0 0 1.5 1.5h15.5" />
      <rect className="zs-nav-fill" x="7" y="12.5" width="3" height="5" rx="1" />
      <rect className="zs-nav-fill" x="11.5" y="9" width="3" height="8.5" rx="1" />
      <rect className="zs-nav-fill" x="16" y="5.5" width="3" height="12" rx="1" />
    </>
  ),
  // The computer sidebar's two account links (LearnerSidebarAccount).
  profile: (
    <>
      <circle className="zs-nav-fill" cx="12" cy="7.5" r="4" />
      <path className="zs-nav-fill" d="M4.5 20.5v-1.5a4 4 0 0 1 4-4h7a4 4 0 0 1 4 4v1.5" />
    </>
  ),
  settings: (
    <>
      <path className="zs-nav-fill" d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
}

export default function LearnerNavIcon({ id }) {
  const paths = PATHS[id]
  if (!paths) return <LearnerIcon name={id} size={22} />
  return (
    <svg
      className={`zs-nav-ic zs-nav-ic-${id}`}
      width="23"
      height="23"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths}
    </svg>
  )
}
