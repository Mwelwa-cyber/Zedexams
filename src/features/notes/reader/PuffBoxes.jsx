/**
 * PuffBoxes: the boxes in a note that Puff stands beside.
 *
 * Puff speaks in a bubble when it asks or tells the learner to do something
 * ("Think first", "Puff's tip"). A fact ("Remember", "Did you know?") and an
 * exam alert stay plain, with a line down the side. Boxes next to each other
 * share one Puff: it speaks the bubble, or stands by the plain ones when there
 * is no bubble. The words keep their order, for Listen and for screen readers.
 */
import PuffFriend from '../../../shared/characters/PuffFriend'
import { puffParts } from './readerCore'
import { InlineText } from './ReaderBlock'

function Words({ box, onWord }) {
  return (
    <p>
      <b className="lhx-tip-lead">{box.lead} </b>
      {box.lines.map((l, i) => (
        <span key={i}>
          <InlineText text={l} onWord={onWord} />
          {i < box.lines.length - 1 ? ' ' : ''}
        </span>
      ))}
    </p>
  )
}

export default function PuffBoxes({ blocks, onWord }) {
  const parts = puffParts(blocks)
  const speaks = parts.some((p) => p.says)
  return parts.map(({ says, boxes }, i) => {
    const [first] = boxes
    const words = boxes.map((box, k) => <Words key={k} box={box} onWord={onWord} />)
    // The icon stands there until Puff comes.
    const puff = <PuffFriend act={first.act}>{first.icon}</PuffFriend>
    if (says) {
      return (
        <div key={i} className="lhx-puff-says">
          {puff}
          <div className="lhx-puff-bubble">
            <svg className="lhx-puff-tail" viewBox="0 0 23 24" aria-hidden="true" focusable="false">
              <path className="lhx-puff-tail-fill" d="M22 2 1 17 22 18Z" />
              <path className="lhx-puff-tail-line" d="M21 2 1 17 21 18" />
            </svg>
            {words}
          </div>
        </div>
      )
    }
    return (
      <div key={i} className={first.type === 'exam' ? 'lhx-tipbox' : 'lhx-tipbox lhx-tipbox--fact'}>
        {!speaks && puff}
        <div>{words}</div>
      </div>
    )
  })
}
