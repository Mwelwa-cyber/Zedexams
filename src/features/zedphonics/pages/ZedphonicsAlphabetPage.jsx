import { useNavigate } from 'react-router-dom'
import AlphabetRun from '../components/AlphabetRun'
import Stage from '../components/Stage'
import { ZEDPHONICS_BASE } from '../lib/paths'

export default function ZedphonicsAlphabetPage() {
  const navigate = useNavigate()
  return (
    <Stage rails label="The alphabet">
      <AlphabetRun onLeave={() => navigate(ZEDPHONICS_BASE)} />
    </Stage>
  )
}
