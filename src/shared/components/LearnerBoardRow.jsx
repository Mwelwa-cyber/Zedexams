/**
 * The learner leaderboards' shared parts, so the games, past papers and Today's
 * Quiz boards read as one family: three small numbers about you, the top three
 * side by side, then one row for everybody else.
 *
 *   <LearnerBoardStats stats={[{ key, label, value, emoji }]} />
 *   <LearnerPodium label="Top three this week" places={[first, second, third]} />
 *   <ol className="lhx-rank-list"><LearnerBoardRow {...place} /></ol>
 *
 * A place is `{ rank, name, points, initial, sub, isMe, spoken, open }`.
 * `rank` is what the board worked out (two learners with equal points share
 * one); this prints it and never counts. `name` is printed exactly as given.
 * `spoken` is the whole place as one sentence for a screen reader. `open` is a
 * free place on the podium; offer one only to a learner who may join the board.
 *
 * It decides nothing: no ranking, no reads, no words of its own.
 */
import '../styles/learnerBoard.css'

function Face({ isMe, initial, name }) {
  return (
    <span className="lhx-rank-face" aria-hidden="true">
      {isMe ? '⭐' : initial || String(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  )
}

/** Keep the parts from being read one by one when there is a whole sentence. */
const quiet = (spoken) => (spoken ? { 'aria-hidden': true } : {})

export default function LearnerBoardRow({ rank, name, points, initial, sub, isMe = false, spoken }) {
  return (
    <li className={`lhx-rank-row${isMe ? ' is-me' : ''}`}>
      <span className="lhx-rank-no" {...quiet(spoken)}>{rank ?? '–'}</span>
      <Face isMe={isMe} initial={initial} name={name} />
      <span className="lhx-rank-who" {...quiet(spoken)}>
        <span className="lhx-rank-name">{name}</span>
        {sub && <span className="lhx-rank-sub">{sub}</span>}
      </span>
      <span className="lhx-rank-pts" {...quiet(spoken)}>{points}</span>
      {spoken && <span className="sr-only">{spoken}</span>}
    </li>
  )
}

/** `places` in order, best first. First stands in the middle and tallest. */
export function LearnerPodium({ places, label }) {
  const shown = (places || []).slice(0, 3).map((place, i) => ({ ...place, step: i + 1 }))
  if (!shown.length) return null
  const order = shown.length === 3 ? [shown[1], shown[0], shown[2]] : shown
  return (
    <ol className="lhx-rank-podium" aria-label={label}>
      {order.map((place) => (
        <li
          key={place.key ?? place.step}
          className={`lhx-rank-step is-step${place.step}${place.isMe ? ' is-me' : ''}${place.open ? ' is-open' : ''}`}
        >
          {place.step === 1 && (
            <svg className="lhx-rank-crown" width="26" height="20" viewBox="0 0 26 20" aria-hidden="true">
              <path d="M2 17 4 5l6 6 3-9 3 9 6-6 2 12z" fill="#f5b301" stroke="#3d2c00" strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
          )}
          {place.open
            ? <span className="lhx-rank-face" aria-hidden="true">?</span>
            : <Face isMe={place.isMe} initial={place.initial} name={place.name} />}
          <span className="lhx-rank-name" {...quiet(place.spoken)}>{place.name}</span>
          {place.points && <span className="lhx-rank-pts" {...quiet(place.spoken)}>{place.points}</span>}
          {place.sub && <span className="lhx-rank-sub" {...quiet(place.spoken)}>{place.sub}</span>}
          {!place.open && <span className={`lhx-rank-medal is-rank${place.rank}`} {...quiet(place.spoken)}>{place.rank}</span>}
          {place.spoken && <span className="sr-only">{place.spoken}</span>}
        </li>
      ))}
    </ol>
  )
}

export function LearnerBoardStats({ stats }) {
  return (
    <dl className="lhx-rank-stats">
      {stats.map((stat) => (
        <div className="lhx-rank-stat" key={stat.key}>
          <dt>{stat.label}</dt>
          <dd>{stat.emoji && <span aria-hidden="true">{stat.emoji} </span>}{stat.value}</dd>
        </div>
      ))}
    </dl>
  )
}
