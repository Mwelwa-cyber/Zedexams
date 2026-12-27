import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useUnlockFlow } from '../../../services/entitlements'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { FreeLearnPage } from '../components/doors/DoorPages'
import FrontDoors from '../components/doors/FrontDoors'
import FrontPage from '../components/FrontPage'
import Stage from '../components/Stage'
import useVoice from '../hooks/useVoice'
import { askTeacherToPay, mayOpenAll } from '../lib/access'
import { doorFor } from '../lib/doors'
import { everydayPath, exitsFor } from '../lib/paths'
import { readAccess, readDone, readStories, writeAllOpen } from '../lib/progressStore'

/** The front page of an account that has not paid: the alphabet, and a lock on the rest. A tap on a lock is the site's own way to pay. */
function FreeFront({ account, door, onDoor }) {
  const voice = useVoice()
  const navigate = useNavigate()
  const { requestUnlock } = useUnlockFlow()
  const [from, setFrom] = useState(door)
  const go = (next) => { if (!next) setFrom(door); onDoor(next) }
  const onLocked = () => {
    if (account.isTeacher) askTeacherToPay()
    // Closed a few times, the pop-up rests for a while: then the plans page.
    else if (!requestUnlock('ZEDPHONICS', { screen: 'zedphonics' })) navigate('/my-subscription')
  }
  return door === 'learn'
    ? <FreeLearnPage voice={voice} onDoor={go} onLocked={onLocked} />
    : <FrontDoors from={from} voice={voice} only="learn" exits={exitsFor(account)} onOpen={go} onLocked={onLocked} />
}

/**
 * The front page. `?door=games` is the page behind a door and `?stage=1` the page
 * of one stage, so Back works; `&group=2` opens a stage at a group. The
 * everyday words' door opens their own page.
 */
export default function ZedphonicsHomePage() {
  const account = useAuth()
  const { currentUser, isAdmin, isTeacher } = account
  const paid = mayOpenAll(account)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const open = (paid && Number(params.get('stage'))) || null
  const uid = currentUser?.uid
  const [access, setAccess] = useState(() => readAccess(uid))
  const setAllOpen = (all) => { writeAllOpen(uid, all); setAccess(readAccess(uid)) }
  const wanted = params.get('door')
  const door = wanted === 'words' || (!paid && wanted !== 'learn') ? null : doorFor(wanted)?.id || null
  const setDoor = (id) => (id === 'words' ? navigate(everydayPath()) : setParams(id ? { door: id } : {}, { replace: !id }))
  const setOpen = (n) => setParams(n ? { stage: String(n) } : { door: 'kinds' }, { replace: !n })
  useBackHandler(open !== null || door !== null, () => (open !== null ? setOpen(null) : setDoor(door === 'kinds' ? 'learn' : null)))
  return (
    <>
      <SeoHelmet title="Zedphonics" path="/zedphonics" />
      <Stage label="Zedphonics">
        {paid ? (
          <FrontPage
            exits={exitsFor(account)} done={readDone(uid)} access={access} door={door} open={open} group={Number(params.get('group')) || 0}
            read={readStories(uid)} onDoor={setDoor} onOpen={setOpen} onAllOpen={isAdmin || isTeacher ? setAllOpen : undefined}
          />
        ) : <FreeFront account={account} door={door} onDoor={setDoor} />}
      </Stage>
    </>
  )
}
