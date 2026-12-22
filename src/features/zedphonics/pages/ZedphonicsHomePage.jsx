import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import FrontPage from '../components/FrontPage'
import Stage from '../components/Stage'
import { dayKey } from '../lib/everydayCore'
import { readAccess, readDone, readEveryday, writeAllOpen } from '../lib/progressStore'

/** The front page. `?stage=1` is a phone's page for one stage, so Back works; `&group=2` opens it at a group. */
export default function ZedphonicsHomePage() {
  const { currentUser } = useAuth()
  const [params, setParams] = useSearchParams()
  const open = Number(params.get('stage')) || null
  const uid = currentUser?.uid
  const [access, setAccess] = useState(() => readAccess(uid))
  const setAllOpen = (all) => { writeAllOpen(uid, all); setAccess(readAccess(uid)) }
  const setOpen = (n) => setParams(n ? { stage: String(n) } : {}, { replace: !n })
  useBackHandler(open !== null, () => setOpen(null))
  return (
    <Stage label="Zedphonics">
      <FrontPage
        done={readDone(uid)} access={access} open={open} group={Number(params.get('group')) || 0}
        practised={readEveryday(uid).last === dayKey()} onOpen={setOpen} onAllOpen={setAllOpen}
      />
    </Stage>
  )
}
