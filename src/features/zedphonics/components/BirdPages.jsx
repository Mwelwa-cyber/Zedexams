import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BIRD_GROUPS } from '../lib/birds'
import { checkPath } from '../lib/paths'
import { CloseIcon, LockIcon, NextIcon, SpeakerIcon, TickIcon } from './Icons'
import { NextButton, SoftButton } from './LessonFrame'
import Points, { pointsText } from './Points'

const TINTS = ['blue', 'yellow', 'peach', 'green']

const shutLine = (n) => `Group ${n} opens after ${BIRD_GROUPS[n - 2].name}.`

/** Pick a group: the nine stages, each open as far as its stage is, with a dot for each part. */
export function BirdGroups({ done, points, openTo, voice, onPick, onLeave }) {
  const [shut, setShut] = useState(0)
  return (
    <>
      <div className="zph-rail">
        <div className="zph-rail-top">
          <button type="button" className="zph-round" aria-label="Leave the birds game" onClick={onLeave}><CloseIcon /></button>
          <button type="button" className="zph-round is-say" aria-label="Hear: Pick a group" onClick={() => voice.words('Pick a group')}><SpeakerIcon /></button>
          <h1 className="zph-title">Pick a group</h1>
        </div>
        {shut > 0 && <p className="zph-where" role="status">{shutLine(shut)}</p>}
        {shut > 0 && <Link className="zph-soft" to={checkPath(shut - 1)}>Quick check</Link>}
      </div>
      <div className="zph-mid zph-bird-groups">
        {BIRD_GROUPS.map(({ n, name, show, parts }) => {
          const all = done[n] >= parts.length
          const locked = n > openTo
          return (
            <button key={n} type="button" className={`zph-card ${locked ? 'is-shut' : ''} ${shut === n ? 'is-asked' : ''}`} aria-label={`Group ${n}, ${name}${locked ? ', not open yet' : all ? ', done' : ''}`} onClick={() => (locked ? setShut(n) : onPick(n))}>
              <span className="zph-bird-group">
                <span className={`zph-chip is-${TINTS[(n - 1) % TINTS.length]}`}>{n}</span>
                <span className="zph-reading">{show}</span>
              </span>
              <small>{name}</small>
              <span className="zph-dots" aria-hidden="true">{parts.length > 1 && parts.map((_, i) => <i key={i} className={i < done[n] ? 'is-done' : ''} />)}</span>
              {locked && <span className="zph-lock"><LockIcon size={20} /></span>}
              {all && !locked && <span className="zph-tick"><TickIcon size={18} /></span>}
            </button>
          )
        })}
      </div>
      <div className="zph-rail"><Points points={points} /></div>
    </>
  )
}

const Onward = ({ onClick, words, show }) => (
  <NextButton onClick={onClick} icon={null}>
    <span className="zph-onward">{words} <b className="zph-reading">{show}</b></span>
  </NextButton>
)

/** The end of a part, or of a whole group, with the way on. */
export function BirdsEnd({ group, at, points, openTo, voice, onPart, onGroup, onPick }) {
  const { n, parts } = group
  const things = n === 1 ? 'letters' : n === 2 ? 'words' : 'sounds'
  const more = parts[at + 1]
  const after = BIRD_GROUPS.find((g) => g.n === n + 1)
  const title = more ? `Part ${at + 1} done!` : `You did every ${n === 2 ? 'word' : 'sound'} in group ${n}!`
  const shut = !more && after?.n > openTo
  const ask = more || shut ? '' : after ? `Shall we go to group ${after.n}?` : 'Which group is next?'
  return (
    <>
      <div className="zph-rail">
        {(more || (after && !shut)) && <SoftButton onClick={onPick}>{more ? 'Stop here' : 'Pick another group'}</SoftButton>}
        <SoftButton onClick={() => onPart(more ? at : 0)}>Play again</SoftButton>
      </div>
      <div className="zph-mid">
        <div className="zph-card zph-end-card">
          <div>
            <img src="/images/characters/poses/zed-celebrate.webp" alt="Zed celebrating" />
            <p>{pointsText(points)}</p>
          </div>
          <div>
            <h1>{title}</h1>
            <div className="zph-done-sounds is-many">{parts[at].map(({ t, like }) => <span key={`${t}${like}`} className="zph-reading">{t}</span>)}</div>
            {shut && <p className="zph-shut-line">{shutLine(after.n)} <Link to={checkPath(n)}>Quick check</Link></p>}
            {ask && (
              <p className="zph-birds-ask">
                <button type="button" className="zph-round is-say" aria-label={`Hear: ${ask}`} onClick={() => voice.words(ask)}><SpeakerIcon /></button>{ask}
              </p>
            )}
          </div>
        </div>
      </div>
      <div className="zph-rail">
        {more && <Onward onClick={() => onPart(at + 1)} words={`Next ${things}`} show={more.slice(0, n === 1 ? 3 : n === 2 ? 1 : 2).map(({ t }) => t).join(' ')} />}
        {!more && after && !shut && <Onward onClick={() => onGroup(after.n)} words={`Go to group ${after.n}`} show={after.show} />}
        {!more && (shut || !after) && <NextButton onClick={onPick} icon={<NextIcon />}>Pick another group</NextButton>}
      </div>
    </>
  )
}
