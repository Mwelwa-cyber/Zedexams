import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import FrontPage from '../components/FrontPage'
import Stage from '../components/Stage'
import { readDone } from '../lib/progressStore'

/** The front page. `?stage=1` is a phone's page for one stage, so Back works. */
export default function ZedphonicsHomePage() {
  const { currentUser } = useAuth()
  const [params, setParams] = useSearchParams()
  const open = Number(params.get('stage')) || null
  const setOpen = (n) => setParams(n ? { stage: String(n) } : {}, { replace: !n })
  useBackHandler(open !== null, () => setOpen(null))
  return (
    <Stage label="Zedphonics">
      <FrontPage done={readDone(currentUser?.uid)} open={open} onOpen={setOpen} />
    </Stage>
  )
}
