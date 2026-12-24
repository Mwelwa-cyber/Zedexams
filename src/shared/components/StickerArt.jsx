/**
 * One sticker's picture: its own icon in a ring the colour of its tier. A won
 * one is in full colour with a tick; the others are grey with a small lock in
 * the corner, so a learner can see what there is to win. The page says the
 * same in words; this is decoration.
 */
import { LockClosedIcon } from '@heroicons/react/24/solid'
import '../styles/stickerArt.css'

export default function StickerArt({ badge, earned }) {
  return (
    <span className={`lhx-sticker is-${badge.tier} ${earned ? 'is-won' : 'is-off'}`} aria-hidden="true">
      <span className="lhx-sticker-icon">{badge.icon}</span>
      <span className="lhx-sticker-mark">{earned ? '✓' : <LockClosedIcon width={13} height={13} />}</span>
    </span>
  )
}

/** Won ones first; each half keeps the registry's order. */
export function wonFirst(badges, wonIds) {
  return [...badges].sort((a, b) => Number(wonIds.has(b.id)) - Number(wonIds.has(a.id)))
}
