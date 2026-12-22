import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { BirdGroups, BirdsEnd } from '../components/BirdPages'
import BirdsGame from '../components/BirdsGame'
import Stage from '../components/Stage'
import useVoice from '../hooks/useVoice'
import { birdGroup } from '../lib/birds'
import { ZEDPHONICS_BASE } from '../lib/paths'
import { markBirds, readAccess, readBirds } from '../lib/progressStore'

/** One group, part after part. A group begun before goes on where it stopped. */
function GroupRun({ group, done, points, openTo, voice, onPoint, onPartDone, onGroup, onPick }) {
  const [{ at, over, go }, setPart] = useState(() => ({ at: done < group.parts.length ? done : 0, over: false, go: 0 }))
  const open = (part) => setPart({ at: part, over: false, go: go + 1 })
  if (over) return <BirdsEnd group={group} at={at} points={points} openTo={openTo} voice={voice} onPart={open} onGroup={onGroup} onPick={onPick} />
  return (
    <BirdsGame
      key={go} part={group.parts[at]} points={points} onPoint={onPoint} onLeave={onPick}
      where={`Group ${group.n}${group.parts.length > 1 ? `, part ${at + 1} of ${group.parts.length}` : ''}`}
      onDone={() => { onPartDone(at); setPart({ at, over: true, go }) }}
    />
  )
}

/** The birds game. `?group=1` is a group being played, so Back goes to the groups. */
export default function ZedphonicsBirdsPage() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const navigate = useNavigate()
  const voice = useVoice()
  const [params, setParams] = useSearchParams()
  const [done, setDone] = useState(() => readBirds(uid))
  const [points, setPoints] = useState(0)
  const { openTo } = readAccess(uid)
  const group = birdGroup(Number(params.get('group')))
  const toGroup = (n) => setParams(n ? { group: String(n) } : {}, { replace: Boolean(group) })
  useBackHandler(group !== null, () => toGroup(null))
  return (
    <Stage rails label={group ? `Birds game, group ${group.n}` : 'Birds game'}>
      {group ? (
        <GroupRun
          key={group.n} group={group} done={done[group.n]} points={points} openTo={openTo} voice={voice}
          onPoint={() => setPoints((p) => p + 1)} onPartDone={(at) => setDone(markBirds(uid, group.n, at))}
          onGroup={toGroup} onPick={() => toGroup(null)}
        />
      ) : (
        <BirdGroups done={done} points={points} openTo={openTo} voice={voice} onPick={toGroup} onLeave={() => navigate(ZEDPHONICS_BASE)} />
      )}
    </Stage>
  )
}
