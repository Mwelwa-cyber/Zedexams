import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import ProTag from './ProTag'
import useGlassTile from '../../../hooks/useGlassTile'
import '../../../shared/components/glassSurface.css'
import './teacherWorkspaceSection.css'

/**
 * The ONE studio card — a glass tile carrying the studio's artwork, its
 * badge, its name and its description. The desktop Teacher Workspace grid
 * and the mobile "All Teacher Tools" screen both render THIS; the mobile
 * screen used to have an icon-launcher of its own (a 4-column grid of big
 * icons with the name underneath), which is how the two surfaces came to
 * disagree about what a tool looks like.
 *
 * `compact` is the only difference between them, and it is sizing alone —
 * two columns on a phone rather than auto-filled 220px columns, smaller
 * type, tighter padding. The surface, the hover, the press, the sheen and
 * the badge shimmer are the glass recipe's in both.
 *
 * `locked` shows the "Pro" tag in the badge's place: this plan opens the tool
 * as a sample. The tile stays, and its link still works.
 *
 * The artwork has NO container: it sits directly on the card under a radial
 * glow in the section's accent. A rounded box behind a cut-out icon puts a
 * second, harder-edged tile inside the glass one — the tile the artwork was
 * re-cut to stop drawing.
 *
 * A studio with `onSelect` instead of a `route` does something in place (the
 * phone's Log out card), so it is a button; one with `isPage` (Profile, Help)
 * is not called a studio aloud. They look the same.
 */
export default function StudioCard({ studio, badge, pending = false, compact = false, locked = false }) {
  const Icon = studio.icon
  const badgeLabel = locked ? ', needs the Pro plan' : badge ? `, ${badge.label}` : ''
  const tileRef = useGlassTile()
  const Tile = studio.onSelect ? 'button' : Link
  const tileProps = studio.onSelect
    ? { type: 'button', onClick: studio.onSelect, 'aria-label': studio.title }
    : { to: studio.route, 'aria-label': studio.isPage ? studio.title : `${studio.title}${badgeLabel}. Open studio` }
  return (
    <Tile
      ref={tileRef}
      {...tileProps}
      className={`tws-card glass-tile${compact ? ' is-compact' : ''}`}
    >
      <span className="glass-sheen" aria-hidden="true" />
      <span className="tws-card-top">
        <span
          className={`tws-card-icon ${
            studio.image ? 'is-img glass-artwork' : `tint-${studio.tint || 'teal'}`
          }`}
          aria-hidden="true"
        >
          {studio.image ? (
            <img
              className={studio.boxedArtwork ? 'is-boxed' : undefined}
              src={studio.image}
              alt=""
              loading="lazy"
              draggable="false"
            />
          ) : (
            <Icon size={22} strokeWidth={1.9} />
          )}
        </span>
        {locked ? (
          <ProTag />
        ) : pending ? (
          <span className="tws-pill is-skeleton" aria-hidden="true" />
        ) : badge?.type === 'saved' ? (
          <span className="tws-pill kind-saved" aria-hidden="true">{badge.count}<span className="tws-pill-word">&nbsp;SAVED</span></span>
        ) : badge?.type === 'new' ? (
          <span className="tws-pill kind-new glass-badge-shimmer" aria-hidden="true">NEW</span>
        ) : badge?.type === 'warning' ? (
          <span className="tws-dot" aria-hidden="true" />
        ) : null}
      </span>
      <span className="tws-card-title">{studio.title}</span>
      <span className="tws-card-desc">{studio.description}</span>
      {compact ? null : (
        <ArrowRight size={16} strokeWidth={2} className="tws-card-arrow" aria-hidden="true" />
      )}
    </Tile>
  )
}
