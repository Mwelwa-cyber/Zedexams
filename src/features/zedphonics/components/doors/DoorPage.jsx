import { doorFit } from '../../lib/doors'
import { BackIcon } from '../Icons'
import { Note } from '../LessonFrame'
import { useStage } from '../stageContext'
import { Pal, Twinkle } from './DoorScenes'
import Touch from './Touch'
import './doors.css'

/** The sizes every part of the doors is drawn from. Lengths are in layout pixels. */
export function useDoorFit() {
  const stage = useStage()
  const { z, w, h, band, u, arch } = doorFit(stage)
  return {
    className: `zph-doors ${stage.wide ? 'is-big' : ''}`,
    style: { '--z': `${z.toFixed(3)}px`, '--w': `${w}px`, '--h': `${h}px`, '--u': `${u.toFixed(3)}px`, '--band': `${band}px`, '--arch': `${arch}px` },
  }
}

/** The page behind a door: its colours, its friend at the left, and what is inside. */
export default function DoorPage({ door, back, backTo, voice, note, children }) {
  const { className, style } = useDoorFit()
  return (
    <div className={`${className} is-${door.id}`} style={style}>
      <div className="zph-door-land" aria-hidden="true">
        <svg viewBox="0 0 800 360" preserveAspectRatio="none"><path d="M0 292Q200 262 400 288T800 280V360H0Z" /></svg>
        {door.id === 'stories' && (
          <svg viewBox="0 0 800 360" preserveAspectRatio="xMidYMid slice"><Twinkle x={150} y={40} r={9} /><Twinkle x={24} y={150} r={6} fill="#fff" after={0.6} /><Twinkle x={780} y={60} r={7} fill="#fff" after={1.2} /><Twinkle x={420} y={14} r={6} after={0.4} /></svg>
        )}
      </div>
      <div className="zph-door-side">
        <button type="button" className="zph-door-back" aria-label={backTo} onClick={back}><BackIcon size={26} /></button>
        <div>
          <Touch className="zph-pal" aria-label={`Hear: ${door.name}`} onClick={() => voice.words(door.name)}><Pal door={door.id} /></Touch>
          <h1>{door.name}</h1>
        </div>
        <Note text={note} waiting={voice.waiting} />
      </div>
      {children}
    </div>
  )
}
