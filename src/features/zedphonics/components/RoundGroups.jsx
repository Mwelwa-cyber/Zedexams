import { useState } from 'react'
import { Link } from 'react-router-dom'
import { checkPath, stagePath } from '../lib/paths'
import { starsFor } from '../lib/roundCore'
import { wideOf } from '../lib/slideCore'
import { underStrip } from '../lib/stripFit'
import { STAGES } from '../lib/zedphonicsContent'
import { CloseIcon, LockIcon, SpeakerIcon, StarIcon } from './Icons'
import Points from './Points'
import { useStage } from './stageContext'

/** Why a group is shut, and the way to open it: the check before its stage, or its own lessons. */
function Shut({ group: { n, stage, part, name }, access }) {
  const early = stage > access.openTo
  return (
    <>
      <p className="zph-where" role="status">{early ? `Group ${n} opens after ${STAGES[stage - 2].name}.` : `Read a few words in ${name} first.`}</p>
      <Link className="zph-soft" to={early ? checkPath(stage - 1) : stagePath(stage, part)}>{early ? 'Quick check' : 'Go to the words'}</Link>
    </>
  )
}

/**
 * Pick a group: a colourful card for each, with a few of its sounds on it and up
 * to three stars for the words already done. The game inside wears the same colour.
 */
export default function RoundGroups({ game, isShut, matched, points, access, voice, onPick, onLeave }) {
  const [shut, setShut] = useState(null)
  const { strip, gap, midW, midH } = underStrip(useStage())
  return (
    <div className="zph-game" style={{ '--strip': `${strip}px`, '--w': `${midW}px`, '--h': `${midH}px`, gap: `${gap}px` }}>
      <div className="zph-strip">
        <button type="button" className="zph-round" aria-label={`Leave the game: ${game.name}`} onClick={onLeave}><CloseIcon /></button>
        <div className="zph-strip-ask">
          <button type="button" className="zph-big-say" aria-label="Hear: Pick a group" onClick={() => voice.words('Pick a group')}><SpeakerIcon size={28} /></button>
          {shut ? <Shut group={shut} access={access} /> : <h1 className="zph-title">Pick a group</h1>}
        </div>
        <Points points={points} />
      </div>
      <div className="zph-group-cards" style={{ '--cols': Math.ceil(game.groups.length / 2) }}>
        {game.groups.map((group) => {
          const { n, name, sounds, items } = group
          const locked = isShut(group)
          const stars = starsFor(items.filter((w) => matched.includes(w.id)).length, items.length)
          return (
            <button
              key={n} type="button" onClick={() => (locked ? setShut(group) : onPick(n))}
              className={`zph-group-card is-tint-${n} ${locked ? 'is-shut' : ''} ${shut === group ? 'is-asked' : ''}`} style={{ '--ems': sounds.reduce((sum, x) => sum + Math.max(wideOf(x), 1.35), 0) }}
              aria-label={`Group ${n}, ${name}${locked ? ', not open yet' : stars === 3 ? ', done' : ''}`}
            >
              <span className="zph-group-top">
                <b>{n}</b>
                {locked ? <LockIcon size={22} /> : <span className="zph-group-stars" data-stars={stars}>{[1, 2, 3].map((k) => <StarIcon key={k} empty={k > stars} />)}</span>}
              </span>
              <span className="zph-group-sounds">{sounds.map((s) => <span key={s} className="zph-reading">{s}</span>)}</span>
              <small>{name}</small>
            </button>
          )
        })}
      </div>
    </div>
  )
}
