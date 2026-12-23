import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import FrontPage from '../components/FrontPage'
import Stage from '../components/Stage'
import { dayKey } from '../lib/everydayCore'
import { doorFor } from '../lib/doors'
import { readAccess, readDone, readEveryday, readStories, writeAllOpen } from '../lib/progressStore'

/**
 * The front page. `?door=sound` is the page behind a door and `?stage=1` the page
 * of one stage, so Back works; `&group=2` opens a stage at a group.
 */
export default function ZedphonicsHomePage() {
  const { currentUser } = useAuth()
  const [params, setParams] = useSearchParams()
  const open = Number(params.get('stage')) || null
  const uid = currentUser?.uid
  const [access, setAccess] = useState(() => readAccess(uid))
  const setAllOpen = (all) => { writeAllOpen(uid, all); setAccess(readAccess(uid)) }
  const door = doorFor(params.get('door'))?.id || null
  const setDoor = (id) => setParams(id ? { door: id } : {}, { replace: !id })
  const setOpen = (n) => setParams(n ? { stage: String(n) } : { door: 'kinds' }, { replace: !n })
  useBackHandler(open !== null || door !== null, () => (open !== null ? setOpen(null) : setDoor(door === 'kinds' ? 'learn' : null)))
  return (
    <Stage label="Zedphonics">
      <FrontPage
        done={readDone(uid)} access={access} door={door} open={open} group={Number(params.get('group')) || 0}
        practised={readEveryday(uid).last === dayKey()} read={readStories(uid)}
        onDoor={setDoor} onOpen={setOpen} onAllOpen={setAllOpen}
      />
    </Stage>
  )
}
