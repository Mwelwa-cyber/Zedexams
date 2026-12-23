import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import useTimers from '../../hooks/useTimers'
import { DOORS } from '../../lib/doors'
import { ZEDPHONICS_EXITS, teacherPath } from '../../lib/paths'
import { SOON, Soon } from './Soon'
import { useDoorFit } from './DoorPage'
import { GamesScene, LearnScene, StoriesScene, WordsScene, WriteScene } from './DoorScenes'
import Touch, { still } from './Touch'

const SCENES = { learn: LearnScene, words: WordsScene, games: GamesScene, write: WriteScene, stories: StoriesScene }
const TURN = 4200
const OPENING = 700

/**
 * The front page: five big doors, and nothing else for a child to choose. One
 * door moves at a time, left to right, so the page stays calm; a door that is
 * touched answers, says its name and opens. With `only`, every other door is
 * greyed out and says it is coming soon; `exits` are the ways out then.
 */
export default function FrontDoors({ from, voice, only, exits, onOpen }) {
  const { className, style } = useDoorFit()
  const [turn, setTurn] = useState(() => Math.max(0, DOORS.findIndex((d) => d.id === from)))
  const [opening, setOpening] = useState(null)
  const { later } = useTimers()

  useEffect(() => {
    if (opening || only) return undefined
    const beat = setInterval(() => setTurn((n) => (n + 1) % DOORS.length), TURN)
    return () => clearInterval(beat)
  }, [opening, only])

  const open = ({ id, name }) => {
    if (opening) return
    if (only && only !== id) { voice.words(SOON); return }
    setOpening(id)
    voice.words(name)
    later(still() ? 0 : OPENING, () => onOpen(id))
  }
  return (
    <div className={`${className} is-front`} style={style}>
      <header className="zph-door-head">
        <h1 aria-label="Zedphonics">{[...'Zedphonics'].map((letter, i) => <span key={i} aria-hidden="true">{letter}</span>)}</h1>
        <nav aria-label="For grown-ups">
          {!only && <Link to={teacherPath()}>For teachers</Link>}
          {[...(exits || ZEDPHONICS_EXITS)].reverse().map(({ to, label }) => <Link key={to} to={to}>{label}</Link>)}
        </nav>
      </header>
      <div className="zph-door-row">
        {DOORS.map((door, i) => {
          const Scene = SCENES[door.id]
          const shut = Boolean(only) && only !== door.id
          const moving = opening ? opening === door.id : only ? !shut : turn === i
          // One that is not open yet stays still: it only says so.
          const Door = shut ? 'button' : Touch
          return (
            <Door key={door.id} {...(shut ? { type: 'button' } : { far: 118 })} className={`zph-door is-${door.id} ${moving ? 'is-moving' : ''} ${opening && !moving ? 'is-waiting' : ''} ${shut ? 'zph-touch is-soon' : ''}`} aria-disabled={shut || undefined} onClick={() => open(door)}>
              <span className="zph-door-pic" aria-hidden="true"><Scene /></span>
              <span className="zph-door-name"><b data-moves="beat">{door.name}</b></span>
              {shut && <Soon />}
            </Door>
          )
        })}
      </div>
    </div>
  )
}
