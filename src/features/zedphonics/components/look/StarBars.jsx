import { StarIcon } from '../Icons'

/** How far along: a bar for each part, and a star that sits on the one the child is at. */
export default function StarBars({ at, of, label }) {
  return (
    <div className="zph-star-bars" role="img" aria-label={label}>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={i < at ? 'is-done' : i === at ? 'is-now' : ''}>{i === at && <StarIcon size={26} />}</span>
      ))}
    </div>
  )
}
