import { CloseIcon, NextIcon, SpeakerIcon } from './Icons'
import Robot from './look/Robot'
import { useStage } from './stageContext'

/** One mark per part of the lesson: green done, orange now, grey to come. */
function Bars({ count, now }) {
  return (
    <div className="zph-bars" role="img" aria-label={`Part ${now + 1} of ${count}`}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={i < now ? 'is-done' : i === now ? 'is-now' : ''} />
      ))}
    </div>
  )
}

export function NextButton({ onClick, children = 'Next', icon = <NextIcon /> }) {
  return <button type="button" className="zph-next" onClick={onClick}>{icon}{children}</button>
}

export const SoftButton = ({ onClick, children, ...rest }) => (
  <button type="button" className="zph-soft" onClick={onClick} {...rest}>{children}</button>
)

/**
 * The one line of words that changes: what just happened, or that a sound the
 * child asked for has no recording yet.
 */
export const Note = ({ text, waiting }) => (
  <p className="zph-note" role="status">{text || (waiting ? 'Sound to come. Say it together!' : '')}</p>
)

/**
 * The frame around every lesson step. On a phone and tablet the buttons sit at
 * the left and right and the middle takes the full height; on a computer the
 * same pieces go above and below it. `robot` is how the robot sits beside them.
 */
export default function LessonFrame({ title, say = title, where, bars, voice, note, onLeave, tools, next, robot, children }) {
  const { wide } = useStage()
  const leave = (
    <button type="button" className="zph-round" aria-label="Leave the lesson" onClick={onLeave}><CloseIcon /></button>
  )
  const heading = (
    <>
      <button type="button" className="zph-round is-say" aria-label={`Hear: ${say}`} onClick={() => voice.words(say)}>
        <SpeakerIcon />
      </button>
      <h1 className="zph-title">{title}</h1>
    </>
  )
  const line = <Note text={note} waiting={voice.waiting} />
  const friend = robot && <Robot pose={robot} happy={/!$/.test(note)} />

  if (wide) {
    return (
      <>
        <div className="zph-top">{leave}<Bars {...bars} /></div>
        <div className="zph-heading">{heading}{where && <span className="zph-where">{where}</span>}</div>
        <div className="zph-mid">{children}</div>
        <div className="zph-foot">{friend}{tools}{line}{next}</div>
      </>
    )
  }
  return (
    <>
      <div className="zph-rail">
        <div className="zph-rail-top">{leave}{heading}</div>
        {where && <span className="zph-where">{where}</span>}
        <Bars {...bars} />
        {line}
        {friend}
      </div>
      <div className="zph-mid">{children}</div>
      <div className="zph-rail">{tools}{next}</div>
    </>
  )
}
