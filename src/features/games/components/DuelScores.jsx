/** Both scores of a race, side by side, on its end screen. */
export default function DuelScores({ mine, theirName, theirs }) {
  return (
    <span className="lhx-duel-end">
      <span className="lhx-duel-end-box is-me"><span>You</span><b>{mine}</b></span>
      <span className="lhx-duel-end-box"><span>{theirName}</span><b>{theirs}</b></span>
    </span>
  )
}
