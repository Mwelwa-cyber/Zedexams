/**
 * GameIcon — the small drawn picture on the left of a games-page row, and
 * on each subject group's header.
 *
 * Drawn as inline SVG rather than emoji so every phone shows the same
 * picture: an emoji is drawn by the phone's own font, so "🔤" was a pink
 * "ABCD" tile on one handset and plain letters on another. The owner chose
 * these pictures on 2026-12-21 from a screenshot of the page.
 *
 * Which picture a row gets is decided in `gameIconKey` (gamesHubCore), not
 * here, so the rule is node-tested; this file only draws.
 *
 * Every picture is decoration: the row's name says what the game is, so
 * the SVG is aria-hidden and has no title.
 */

function Letter({ x, y, size = 9, fill = '#fff', children }) {
  return (
    <text x={x} y={y} fontSize={size} fontWeight="900" fill={fill} textAnchor="middle" fontFamily="Nunito, ui-sans-serif, sans-serif">
      {children}
    </text>
  )
}

const ICONS = {
  spell: (
    <>
      <rect x="10" y="3" width="12" height="12" rx="2.5" fill="#4f8df5" /><Letter x="16" y="12.5">A</Letter>
      <rect x="3" y="16" width="12" height="12" rx="2.5" fill="#ef5350" /><Letter x="9" y="25.5">B</Letter>
      <rect x="17" y="16" width="12" height="12" rx="2.5" fill="#f5b400" /><Letter x="23" y="25.5">C</Letter>
    </>
  ),
  book: (
    <>
      <path d="M3 8c4-1.5 8-1.5 13 1v17c-5-2.5-9-2.5-13-1z" fill="#fff" stroke="#6b56c9" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M29 8c-4-1.5-8-1.5-13 1v17c5-2.5 9-2.5 13-1z" fill="#fff" stroke="#6b56c9" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M6 13h6M6 17h6M20 13h6M20 17h6" stroke="#b7aef0" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  brain: (
    <>
      <path d="M16 6c-2-2.5-7-2-8 1.5-3.5.5-5 4.5-3 7-2 2.5-.5 7 3 7.5 1 3.5 6 4 8 1.5z" fill="#f78fb3" />
      <path d="M16 6c2-2.5 7-2 8 1.5 3.5.5 5 4.5 3 7 2 2.5.5 7-3 7.5-1 3.5-6 4-8 1.5z" fill="#f06c9b" />
      <path d="M16 6v17M10 11c2 0 3 1 3 3M22 11c-2 0-3 1-3 3M9 18c2 0 3-1 4-2M23 18c-2 0-3-1-4-2" stroke="#c2185b" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </>
  ),
  path: (
    <>
      <path d="M9 24c0-6 6-4 8-9s6-4 7-6" stroke="#5c6bc0" strokeWidth="2" fill="none" strokeDasharray="2.5 2.5" />
      <circle cx="8" cy="24" r="4" fill="#4f8df5" />
      <circle cx="24" cy="8" r="4" fill="#ef5350" />
      <Letter x="9" y="10" size={8} fill="#4f5bb5">2</Letter>
      <Letter x="24" y="27" fill="#2e9e5b">3</Letter>
    </>
  ),
  ladder: (
    <>
      <path d="M11 4 7 28M24 4l-4 24" stroke="#c97a2b" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M10 9h13M9 15h13M8 21h13" stroke="#e39b4b" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  percent: (
    <>
      <path d="M24 6 8 26" stroke="#2f6fe4" strokeWidth="3" strokeLinecap="round" />
      <circle cx="9.5" cy="9.5" r="4" fill="none" stroke="#2f6fe4" strokeWidth="3" />
      <circle cx="22.5" cy="22.5" r="4" fill="none" stroke="#2f6fe4" strokeWidth="3" />
    </>
  ),
  punctuation: (
    <>
      <path d="M8 9c0-3 2-4 4-4v3c-1 0-1.5.8-1.5 2H12v5H7V9zM18 9c0-3 2-4 4-4v3c-1 0-1.5.8-1.5 2H22v5h-5V9z" fill="#7c4dff" />
      <path d="M8 21h16M8 26h10" stroke="#b39ddb" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  story: (
    <>
      <rect x="6" y="3" width="20" height="26" rx="3" fill="#ffb74d" />
      <rect x="9" y="6" width="14" height="9" rx="2" fill="#fff3e0" />
      <path d="M11 13l3-4 3 3 2-2 2 3" stroke="#43a047" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
      <path d="M10 19h12M10 23h9" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  controller: (
    <>
      <path d="M9 10h14c4 0 6 3 6.5 8 .5 4-3 5-5 2.5S22 19 20.5 19h-9c-1.5 0-2.5 3-5 3S2 22 2.5 18C3 13 5 10 9 10z" fill="#3b3f4a" />
      <path d="M8 14.5v5M5.5 17h5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="22" cy="15" r="1.4" fill="#f5b400" />
      <circle cx="24.5" cy="17.5" r="1.4" fill="#ef5350" />
      <circle cx="19.5" cy="17.5" r="1.4" fill="#4f8df5" />
      <circle cx="22" cy="20" r="1.4" fill="#2e9e5b" />
    </>
  ),
  label: (
    <>
      <path d="m3 10 8-3 10 3 8-3v16l-8 3-10-3-8 3z" fill="#9bd38a" />
      <path d="M11 7v16M21 10v16" stroke="#6fae5e" strokeWidth="1.2" />
      <path d="M4 20c4-2 8 2 12 0s8-3 12-1" stroke="#4f8df5" strokeWidth="1.6" fill="none" />
      <path d="M16 17s-5-4.5-5-8.5a5 5 0 0 1 10 0c0 4-5 8.5-5 8.5z" fill="#ef4444" />
      <circle cx="16" cy="8.5" r="1.8" fill="#fff" />
    </>
  ),
  zambia: (
    <>
      <path d="M5 13c3-1 5-4 9-4 2 0 3-3 6-3l3 4c2 0 4 2 4 4l-3 3c0 3-2 5-5 6l-5-1c-3 2-6 0-6-2l-3-1c-2-2-2-5 0-6z" fill="#1f9a4b" />
      <rect x="18" y="15" width="3" height="8" fill="#e53935" />
      <rect x="21" y="15" width="3" height="8" fill="#212121" />
      <rect x="24" y="15" width="3" height="8" fill="#ff9800" />
    </>
  ),
  government: (
    <>
      <path d="M3 12h26L16 4z" fill="#8d6e63" />
      <path d="M6 13v11M11 13v11M16 13v11M21 13v11M26 13v11" stroke="#6d4c41" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="3" y="25" width="26" height="3" rx="1" fill="#6d4c41" />
    </>
  ),
  map: (
    <>
      <path d="m3 8 8-3 10 3 8-3v19l-8 3-10-3-8 3z" fill="#81d4fa" />
      <path d="M11 5v19M21 8v19" stroke="#4fc3f7" strokeWidth="1.2" />
      <path d="M6 16c3-3 6 2 9-1s6-4 11-1" stroke="#ef5350" strokeWidth="1.8" fill="none" strokeDasharray="2 2" />
    </>
  ),
  'group-words': (
    <>
      <rect x="1" y="5" width="30" height="22" rx="6" fill="#9b4dca" />
      <Letter x="16" y="20.5" size={11}>abc</Letter>
    </>
  ),
  'group-maths': (
    <>
      <rect x="2" y="2" width="13" height="13" rx="3" fill="#90a4ae" />
      <rect x="17" y="2" width="13" height="13" rx="3" fill="#90a4ae" />
      <rect x="2" y="17" width="13" height="13" rx="3" fill="#90a4ae" />
      <rect x="17" y="17" width="13" height="13" rx="3" fill="#90a4ae" />
      <Letter x="8.5" y="12">1</Letter><Letter x="23.5" y="12">2</Letter>
      <Letter x="8.5" y="27">3</Letter><Letter x="23.5" y="27">4</Letter>
    </>
  ),
  'group-science': (
    <>
      <path d="M13 4h6l-1 3v8l-2 2" stroke="#546e7a" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 17a8 8 0 0 0 13 6" stroke="#78909c" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M6 28h20M13 23v5" stroke="#546e7a" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  'group-social': (
    <>
      <circle cx="16" cy="16" r="13" fill="#4f8df5" />
      <path d="M9 8c3 0 4 3 7 3s2 4-1 5-3 4-6 3-4-5-3-8 1-3 3-3zM20 18c3-1 6 1 6 4-2 3-5 4-7 3-1-2-1-6 1-7z" fill="#43a047" />
    </>
  ),
}

/** Every name `GameIcon` can draw — the test pins gameIconKey to this list. */
export const GAME_ICON_NAMES = Object.keys(ICONS)

export default function GameIcon({ name, size = 30 }) {
  const art = ICONS[name] || ICONS.controller
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="lhx-game-art">
      {art}
    </svg>
  )
}
