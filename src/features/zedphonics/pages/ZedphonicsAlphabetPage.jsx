import { useNavigate, useSearchParams } from 'react-router-dom'
import AlphabetRun from '../components/AlphabetRun'
import Stage from '../components/Stage'
import { doorPath, isForClass, openDoorPath, teacherPath } from '../lib/paths'

/** `open`: the free alphabet every teacher and learner has. */
export default function ZedphonicsAlphabetPage({ open = false }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  return (
    <Stage rails label="The alphabet">
      <AlphabetRun onLeave={() => navigate(open ? openDoorPath('learn') : isForClass(params) ? teacherPath() : doorPath('learn'))} />
    </Stage>
  )
}
