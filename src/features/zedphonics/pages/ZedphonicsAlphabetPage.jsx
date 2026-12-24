import { useNavigate, useSearchParams } from 'react-router-dom'
import AlphabetRun from '../components/AlphabetRun'
import Stage from '../components/Stage'
import useDesk from '../hooks/useDesk'
import { doorPath, isForClass, openDoorPath } from '../lib/paths'

/** `open`: the free alphabet every teacher and learner has. */
export default function ZedphonicsAlphabetPage({ open = false }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { teacherPath } = useDesk()
  return (
    <Stage rails label="The alphabet">
      <AlphabetRun onLeave={() => navigate(isForClass(params) ? teacherPath() : open ? openDoorPath('learn') : doorPath('learn'))} />
    </Stage>
  )
}
