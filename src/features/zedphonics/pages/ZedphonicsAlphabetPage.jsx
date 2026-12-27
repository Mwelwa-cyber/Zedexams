import { useNavigate, useSearchParams } from 'react-router-dom'
import AlphabetRun from '../components/AlphabetRun'
import Stage from '../components/Stage'
import { doorPath, isForClass, teacherPath } from '../lib/paths'

/** The alphabet, free for every teacher and learner. */
export default function ZedphonicsAlphabetPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  return (
    <Stage rails label="The alphabet">
      <AlphabetRun onLeave={() => navigate(isForClass(params) ? teacherPath() : doorPath('learn'))} />
    </Stage>
  )
}
