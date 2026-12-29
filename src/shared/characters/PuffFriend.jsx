/**
 * Puff, the purple friend, standing beside a box in the notes. It moves once
 * each time it comes into view, then keeps still while the child reads.
 *
 * Purely decorative, so it is aria-hidden and takes no taps. It arrives as
 * Blop does (friendArrival.js): after the page, only near the screen, stopped
 * when scrolled away, and as one still picture for someone who has asked for
 * less movement, is saving data, or is on a very slow link.
 *
 * Its box is there from the start, so the words beside it never shift. Until
 * Puff arrives, or if it cannot (offline), the box shows `children`.
 */
import { useEffect, useRef, useState } from 'react'
import { useDataSaver } from '../../contexts/DataSaverContext'
import { playInView, staysStill, useComesNear } from './friendArrival'

/** @param {'example'|'check'|'ponder'|'key'|'remember'|'done'} props.act */
export default function PuffFriend({ act, className = '', children = null }) {
  const box = useRef(null)
  const stage = useRef(null)
  const { dataSaver } = useDataSaver()
  const near = useComesNear(box)
  const [here, setHere] = useState(false)

  useEffect(() => {
    if (!near) return undefined
    let gone = false
    let puff = null
    let stop = null
    import('./puff/puffPlayer.js')
      .then(({ createPuff }) => {
        if (gone) return
        const still = dataSaver || staysStill()
        puff = createPuff(stage.current, act, { still })
        setHere(true)
        if (!still) stop = playInView(box.current, puff)
      })
      .catch(() => { /* what stood there before stays */ })
    return () => { gone = true; stop?.(); puff?.destroy(); setHere(false) }
  }, [near, dataSaver, act])

  return (
    <span ref={box} className={`puff-friend ${here ? 'is-here' : ''} ${className}`.trim()} aria-hidden="true">
      {!here && children}
      <span ref={stage} className="puff-friend-stage" />
    </span>
  )
}
