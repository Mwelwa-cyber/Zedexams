import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { SamplePage } from '../components/doors/DoorPages'
import FrontDoors from '../components/doors/FrontDoors'
import Stage from '../components/Stage'
import useVoice from '../hooks/useVoice'
import { TEACHER_DESK, openExits } from '../lib/paths'

function Doors({ exits, door, onDoor }) {
  const voice = useVoice()
  const [from, setFrom] = useState(door)
  const go = (next) => { if (!next) setFrom(door); onDoor(next) }
  return door ? <SamplePage voice={voice} onDoor={go} /> : <FrontDoors from={from} voice={voice} only="learn" exits={exits} onOpen={go} />
}

/**
 * Zedphonics for every teacher and learner: the alphabet is open and free, and
 * everything else is there to see, greyed out. It reads and saves nothing. A
 * teacher goes on to the teachers' page, where the worksheets and the guide are.
 */
export default function ZedphonicsOpenPage() {
  const { isAdmin, isTeacher } = useAuth()
  const [params, setParams] = useSearchParams()
  const door = params.get('door') === 'learn' ? 'learn' : null
  const setDoor = (id) => setParams(id ? { door: id } : {}, { replace: !id })
  useBackHandler(door !== null, () => setDoor(null))
  if (isTeacher && !isAdmin) return <Navigate to={TEACHER_DESK.teacherPath()} replace />
  return (
    <>
      <SeoHelmet title="Zedphonics" path="/zedphonics" />
      <Stage label="Zedphonics">
        <Doors exits={openExits({ isAdmin })} door={door} onDoor={setDoor} />
      </Stage>
    </>
  )
}
