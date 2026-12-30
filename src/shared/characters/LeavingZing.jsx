/**
 * Zing in the "Leave this quiz?" question: it shivers and looks sad while it
 * waits, jumps for joy at "Keep going", and waves at "Leave" with no sad face
 * after them. It never blames: the question's own words stay as they are.
 *
 * `useLeavingZing()` gives the question three things:
 *   zing    the picture, to put above the title
 *   said    what Zing says once they have answered, or '' while it asks
 *   answer(act, then)  'glad' or 'bye': the move first, and then `then()`
 *   hurry() ends that wait now (a tap, Escape, the phone's Back)
 *
 * Nobody waits for Zing. When it is not moving (less movement asked for, saving
 * data, a slow link, or it has not arrived yet), `then()` is called at once.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useDataSaver } from '../../contexts/DataSaverContext'
import { staysStill } from './friendArrival'
import { buzzOnLeave } from './leaveBuzz'
import './leavingZing.css'

// Long enough to see the jump land, and the wave.
const ANSWERS = {
  glad: { words: 'Yes! Let’s go on', wait: 1150 },
  bye: { words: 'See you soon!', wait: 1100 },
}

function LeavingZing({ mover }) {
  const stage = useRef(null)
  const { dataSaver } = useDataSaver()
  const [quiet] = useState(() => dataSaver || Boolean(navigator.webdriver) || staysStill())
  const [moving, setMoving] = useState(false)

  useEffect(() => {
    if (quiet) return undefined
    let gone = false
    let made = null
    import('./zing/zingPlayer.js')
      .then(({ createZing }) => createZing(stage.current, 'sad', ['glad', 'bye']))
      .then((zing) => {
        if (gone) { zing.destroy(); return }
        made = zing
        mover.current = zing
        setMoving(true)
        zing.play()
      })
      .catch(() => { /* the still picture stays */ })
    return () => { gone = true; mover.current = null; made?.destroy() }
  }, [quiet, mover])

  return (
    <span className="leaving-zing" aria-hidden="true">
      {!moving && <img src={`/images/characters/friends/zing-${quiet ? 'sad' : 'start'}.webp`} alt="" width="240" height="240" draggable="false" />}
      <span ref={stage} />
    </span>
  )
}

/** @param {{open: boolean, muted?: () => boolean}} options  muted: the page's own sound switch */
export function useLeavingZing({ open, muted }) {
  const mover = useRef(null)
  const ending = useRef(null)
  const [said, setSaid] = useState('')

  const mutedRef = useRef(muted)
  useEffect(() => { mutedRef.current = muted })
  useEffect(() => {
    if (!open) return undefined
    buzzOnLeave(mutedRef.current)
    // The question can go by itself (the race ended, the page changed).
    return () => { clearTimeout(ending.current?.timer); ending.current = null; setSaid('') }
  }, [open])

  const hurry = useCallback(() => {
    const end = ending.current
    if (!end) return false
    clearTimeout(end.timer)
    ending.current = null
    end.then?.()
    return true
  }, [])

  const answer = (act, then) => {
    if (ending.current) return
    if (!mover.current) { then?.(); return }
    mover.current.turnTo(act)
    setSaid(ANSWERS[act].words)
    ending.current = { then, timer: setTimeout(hurry, ANSWERS[act].wait) }
  }

  return { zing: open ? <LeavingZing mover={mover} /> : null, said, answer, hurry }
}
