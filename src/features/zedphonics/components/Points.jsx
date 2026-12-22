import { StarIcon } from './Icons'

export const pointsText = (points) => `${points} point${points === 1 ? '' : 's'}`

/** The child's points so far. They only ever go up. */
export default function Points({ points }) {
  return (
    <div className="zph-points" role="img" aria-label={pointsText(points)}>
      <StarIcon /><span key={points} className={points ? 'is-new' : ''}>{points}</span>
    </div>
  )
}
