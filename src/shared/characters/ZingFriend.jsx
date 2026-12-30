/**
 * Zing, the orange friend of quizzes, past papers and games. It moves once
 * each time it comes into view (or once only, with `once`), then keeps still
 * while the learner reads.
 *
 * Purely decorative: the verdict is always in words beside it, so it is
 * aria-hidden and takes no taps. A small still Zing stands there at once and
 * the moving one takes its place (friendArrival.js: after the page, only near
 * the screen, stopped when scrolled away). Someone who has asked for less
 * movement, is saving data, or is on a very slow link gets one still picture
 * of the moment instead.
 *
 * It fills the box its caller gives it and keeps its shape.
 */
import { useEffect, useRef, useState } from 'react'
import { useDataSaver } from '../../contexts/DataSaverContext'
import { playInView, staysStill, useComesNear } from './friendArrival'
import './zingFriend.css'

const picture = (name) => `/images/characters/friends/zing-${name}.webp`
// The first picture of every move, and what each move is about in one picture.
const START = picture('start')
const MOMENT = {
  right: picture('right'), three: picture('right'), six: picture('right'), go: picture('right'),
  again: picture('again'), timed: picture('timed'), ready: START, hello: START,
}

/**
 * @param {'right'|'again'|'three'|'six'|'go'|'ready'|'timed'|'hello'} props.act
 * @param {boolean} props.once   moves the first time it is seen, and never again
 * @param {boolean} props.still  only ever the picture of the moment
 */
export default function ZingFriend({ act, once = false, still = false, className = '' }) {
  const box = useRef(null)
  const stage = useRef(null)
  const { dataSaver } = useDataSaver()
  const quiet = still || dataSaver || staysStill()
  const near = useComesNear(box)
  const [moving, setMoving] = useState(false)

  useEffect(() => {
    if (!near || quiet) return undefined
    let gone = false
    let zing = null
    let stop = null
    import('./zing/zingPlayer.js')
      .then(({ createZing }) => createZing(stage.current, act))
      .then((made) => {
        if (gone) { made.destroy(); return }
        zing = once ? { ...made, leave: undefined } : made
        setMoving(true)
        stop = playInView(box.current, zing)
      })
      .catch(() => { /* the still picture stays */ })
    return () => { gone = true; stop?.(); zing?.destroy(); setMoving(false) }
  }, [near, quiet, act, once])

  return (
    <span ref={box} className={`zing-friend ${className}`.trim()} aria-hidden="true" data-act={act}>
      {!moving && <img className="zing-friend-still" src={quiet ? MOMENT[act] : START} alt="" width="240" height="240" decoding="async" draggable="false" />}
      <span ref={stage} />
    </span>
  )
}
