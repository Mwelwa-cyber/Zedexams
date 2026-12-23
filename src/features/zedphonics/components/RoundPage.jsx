import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import useVoice from '../hooks/useVoice'
import { ZEDPHONICS_BASE, checkPath, stagePath } from '../lib/paths'
import { markMatched, readAccess, readDone, readMatched } from '../lib/progressStore'
import { ENOUGH, roundOf } from '../lib/roundCore'
import { STAGES } from '../lib/zedphonicsContent'
import { CloseIcon, LockIcon, SpeakerIcon, TickIcon } from './Icons'
import { NextButton, SoftButton } from './LessonFrame'
import Points, { pointsText } from './Points'
import Stage from './Stage'

const TINTS = ['blue', 'yellow', 'peach', 'green']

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

/** Pick a group, each with the words the child can read, and how many are done. */
function Groups({ game, isShut, matched, points, access, voice, onPick, onLeave }) {
  const [shut, setShut] = useState(null)
  return (
    <>
      <div className="zph-rail">
        <div className="zph-rail-top">
          <button type="button" className="zph-round" aria-label={`Leave the game: ${game.name}`} onClick={onLeave}><CloseIcon /></button>
          <button type="button" className="zph-round is-say" aria-label="Hear: Pick a group" onClick={() => voice.words('Pick a group')}><SpeakerIcon /></button>
          <h1 className="zph-title">Pick a group</h1>
        </div>
        {shut && <Shut group={shut} access={access} />}
      </div>
      <div className="zph-mid zph-bird-groups">
        {game.groups.map((group) => {
          const { n, name, show, items } = group
          const locked = isShut(group)
          const got = items.filter((w) => matched.includes(w.id)).length
          const all = got === items.length
          return (
            <button key={n} type="button" className={`zph-card ${locked ? 'is-shut' : ''} ${shut === group ? 'is-asked' : ''}`} aria-label={`Group ${n}, ${name}${locked ? ', not open yet' : all ? ', done' : ''}`} onClick={() => (locked ? setShut(group) : onPick(n))}>
              <span className="zph-bird-group">
                <span className={`zph-chip is-${TINTS[(n - 1) % TINTS.length]}`}>{n}</span>
                <span className="zph-reading">{show}</span>
              </span>
              <small>{name}</small>
              {got > 0 && !all && <small>{`${got} of ${items.length}`}</small>}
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

/** The end of a round, with the way on: more words of the group, or the next group. */
function End({ game, group, items, left, after, points, onMore, onGroup, onPick }) {
  return (
    <>
      <div className="zph-rail">
        <SoftButton onClick={onPick}>Pick another group</SoftButton>
        {!left && <SoftButton onClick={onMore}>Play again</SoftButton>}
      </div>
      <div className="zph-mid">
        <div className="zph-card zph-end-card">
          <div>
            <img src="/images/characters/poses/zed-celebrate.webp" alt="Zed celebrating" />
            <p>{pointsText(points)}</p>
          </div>
          <div>
            <h1>{left ? 'You did it!' : game.done(group.n)}</h1>
            <div className="zph-done-sounds is-many">{items.map(({ id, text }) => <span key={id} className="zph-reading">{text}</span>)}</div>
          </div>
        </div>
      </div>
      <div className="zph-rail">
        {left && <NextButton onClick={onMore}>More words</NextButton>}
        {after && <NextButton onClick={() => onGroup(after.n)}>{`Go to group ${after.n}`}</NextButton>}
      </div>
    </>
  )
}

/** One group, round after round. */
function GroupRun({ game, Game, group, isShut, matched, points, access, onPoint, onMatch, onGroup, onPick }) {
  const known = game.known(group, access)
  const [{ items, over, go }, setRound] = useState(() => ({ items: roundOf(known, matched, game.round), over: false, go: 0 }))
  if (over) {
    const left = known.some((w) => !matched.includes(w.id))
    const after = game.groups[group.n]
    return (
      <End
        game={game} group={group} items={items} left={left} after={!left && after && !isShut(after) ? after : null} points={points}
        onMore={() => setRound({ items: roundOf(known, matched, game.round), over: false, go: go + 1 })} onGroup={onGroup} onPick={onPick}
      />
    )
  }
  return <Game key={go} items={items} points={points} where={`Group ${group.n}`} onPoint={onPoint} onMatch={onMatch} onLeave={onPick} onDone={() => setRound({ items, over: true, go })} />
}

/**
 * A game of words in short rounds, a group for each step on the way. A group
 * holds only words the child has read, and is shut until there are a few.
 * `?group=1` is a group being played, so Back goes to the groups.
 */
export default function RoundPage({ game, Game }) {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const navigate = useNavigate()
  const voice = useVoice()
  const [params, setParams] = useSearchParams()
  const [matched, setMatched] = useState(() => readMatched(uid, game))
  const [points, setPoints] = useState(0)
  const [access] = useState(() => ({ ...readAccess(uid), done: readDone(uid) }))
  const isShut = (group) => game.known(group, access).length < ENOUGH
  const asked = game.groups.find((g) => g.n === Number(params.get('group')))
  const group = asked && !isShut(asked) ? asked : null
  const toGroup = (n) => setParams(n ? { group: String(n) } : {}, { replace: Boolean(group) })
  useBackHandler(group !== null, () => toGroup(null))
  return (
    <Stage rails label={group ? `${game.name}, group ${group.n}` : game.name}>
      {group ? (
        <GroupRun
          key={group.n} game={game} Game={Game} group={group} isShut={isShut} matched={matched} points={points} access={access}
          onPoint={() => setPoints((p) => p + 1)} onMatch={(id) => setMatched(markMatched(uid, game, id))}
          onGroup={toGroup} onPick={() => toGroup(null)}
        />
      ) : (
        <Groups game={game} isShut={isShut} matched={matched} points={points} access={access} voice={voice} onPick={toGroup} onLeave={() => navigate(ZEDPHONICS_BASE)} />
      )}
    </Stage>
  )
}
