import { useNavigate, useSearchParams } from 'react-router-dom'
import AlphabetRun from '../components/AlphabetRun'
import Stage from '../components/Stage'
import { ZEDPHONICS_BASE, isForClass, teacherPath } from '../lib/paths'

export default function ZedphonicsAlphabetPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  return (
    <Stage rails label="The alphabet">
      <AlphabetRun onLeave={() => navigate(isForClass(params) ? teacherPath() : ZEDPHONICS_BASE)} />
    </Stage>
  )
}
