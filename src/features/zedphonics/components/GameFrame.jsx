import { underStrip } from '../lib/stripFit'
import { CloseIcon, SpeakerIcon } from './Icons'
import { Note } from './LessonFrame'
import Points from './Points'
import { useStage } from './stageContext'

/** Stars that fly out of what was right. */
export const Stars = ({ more }) => <span className="zph-sparks" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((k) => <i key={k} />)}{more && <b>+1</b>}</span>

/**
 * A game under its strip. The children who play cannot read yet: what to do is
 * said, and said again by the big button. `ask` is there for a screen reader.
 */
export default function GameFrame({ ask, say, beside, note, where, at, of, points, onLeave, children }) {
  const { strip, gap, midW, midH } = underStrip(useStage())
  return (
    <div className="zph-game" style={{ '--strip': `${strip}px`, '--w': `${midW}px`, '--h': `${midH}px`, gap: `${gap}px` }}>
      <div className="zph-strip">
        <button type="button" className="zph-round" aria-label="Back to the groups" onClick={onLeave}><CloseIcon /></button>
        <div className="zph-strip-ask">
          <button type="button" className="zph-big-say" aria-label="Hear what to do" onClick={say}><SpeakerIcon size={28} /></button>
          <h1 className="sr-only">{ask}</h1>
          {beside}
        </div>
        <div className="zph-strip-where">
          {note ? <Note text={note} /> : <span className="zph-where">{where}</span>}
          <div className="zph-bars" role="img" aria-label={`Word ${at + 1} of ${of}`}>
            {Array.from({ length: of }, (_, i) => <span key={i} className={i < at ? 'is-done' : i === at ? 'is-now' : ''} />)}
          </div>
        </div>
        <Points points={points} />
      </div>
      {children}
    </div>
  )
}
