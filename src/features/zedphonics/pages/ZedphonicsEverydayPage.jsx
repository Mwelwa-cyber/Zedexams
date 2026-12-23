import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import BirdsGame from '../components/BirdsGame'
import { EverydayBirdsEnd, EverydayEnd, EverydayList, EverydayMeet } from '../components/EverydayPages'
import EverydayTap from '../components/EverydayTap'
import Stage from '../components/Stage'
import useVoice from '../hooks/useVoice'
import { dayKey, dayNumber, finishDay, wordsOn } from '../lib/everydayCore'
import { everydayBirds } from '../lib/everydayWords'
import { ZEDPHONICS_BASE } from '../lib/paths'
import { readEveryday, writeEveryday } from '../lib/progressStore'

/** Today's words in the birds game: one part, every word asked for once. */
function EverydayBirds({ words, onLeave }) {
  const [points, setPoints] = useState(0)
  const [{ over, go }, setGame] = useState({ over: false, go: 0 })
  if (over) return <EverydayBirdsEnd words={words} points={points} onAgain={() => setGame({ over: false, go: go + 1 })} onLeave={onLeave} />
  return (
    <BirdsGame
      key={go} part={everydayBirds(words)} where="Everyday words" back="Back to the everyday words"
      points={points} onPoint={() => setPoints((p) => p + 1)} onDone={() => setGame({ over: true, go })} onLeave={onLeave}
    />
  )
}

/**
 * The everyday words: meet today's five, then tap each as it is said. `?show=`
 * is a page of its own (all, tap, end or birds), so Back goes to today's words.
 */
export default function ZedphonicsEverydayPage() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const navigate = useNavigate()
  const voice = useVoice()
  const [params, setParams] = useSearchParams()
  const [today] = useState(() => dayKey())
  const [saved, setSaved] = useState(() => readEveryday(uid))
  const [back, setBack] = useState(() => saved.missed)
  const [ended, setEnded] = useState(false)
  const words = wordsOn(saved, today)
  const day = dayNumber(saved, today)
  const wanted = params.get('show')
  // The end belongs to a practice just finished, not to a link.
  const show = ['all', 'tap', 'birds'].includes(wanted) || (wanted === 'end' && ended) ? wanted : ''
  const open = (page) => setParams(page ? { show: page } : {}, { replace: Boolean(show) })
  useBackHandler(show !== '', () => open(''))

  const finish = (missed) => {
    const next = finishDay(saved, { words, missed }, today)
    writeEveryday(uid, next)
    setSaved(next)
    setBack(missed)
    setEnded(true)
    open('end')
  }
  const leave = () => navigate(ZEDPHONICS_BASE)
  return (
    <Stage rails look={show === 'birds' ? undefined : 'peach'} label="Everyday words">
      {show === '' && <EverydayMeet words={words} day={day} saved={saved} back={saved.last === today ? [] : back} voice={voice} onOpen={open} onLeave={leave} />}
      {show === 'all' && <EverydayList day={day} saved={saved} voice={voice} onOpen={open} onLeave={leave} />}
      {show === 'tap' && <EverydayTap words={words} day={day} voice={voice} onDone={finish} onLeave={() => open('')} />}
      {show === 'end' && <EverydayEnd words={words} day={day} saved={saved} back={back} onOpen={open} onLeave={leave} />}
      {show === 'birds' && <EverydayBirds words={words} onLeave={() => open('')} />}
    </Stage>
  )
}
