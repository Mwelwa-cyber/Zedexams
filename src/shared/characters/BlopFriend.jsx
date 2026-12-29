/**
 * Blop, the green friend, standing where the page puts it. It waves when it
 * comes into view and then stands still, and again if someone comes back to it.
 *
 * Purely decorative, so it is aria-hidden, takes no taps, and costs the page
 * nothing it is waiting for:
 *   • nothing is asked for until the page itself has loaded and gone quiet, and
 *     only once Blop's place is near the screen;
 *   • a small still picture comes first, then the parts that move;
 *   • only the still picture is shown to someone who has asked for less
 *     movement, is saving data, or is on a very slow link;
 *   • it stops when it is scrolled away.
 *
 * The caller gives it a box of its own (className), so nothing on the page
 * shifts when it arrives.
 */
import { useEffect, useRef, useState } from 'react'
import { useDataSaver } from '../../contexts/DataSaverContext'
import { playInView, staysStill, useComesNear } from './friendArrival'

// Each is the first picture of the move it stands in for, in the same box, so
// the moving Blop takes its place without a jump.
const STILLS = {
  photo: '/images/characters/friends/blop-photo.webp',
  page: '/images/characters/friends/blop-page.webp',
}

/** @param {'photo'|'page'} props.look  in the main page photo, or on a page. */
export default function BlopFriend({ look = 'page', className = '' }) {
  const box = useRef(null)
  const stage = useRef(null)
  const { dataSaver } = useDataSaver()
  const near = useComesNear(box)
  const [moving, setMoving] = useState(false)

  useEffect(() => {
    if (!near || dataSaver || staysStill()) return undefined
    let gone = false
    let blop = null
    let stop = null
    import('./blop/blopPlayer.js')
      .then(({ createBlop }) => createBlop(stage.current, look))
      .then((made) => {
        if (gone) { made.destroy(); return }
        blop = made
        setMoving(true)
        stop = playInView(box.current, blop)
      })
      .catch(() => { /* the still picture stays */ })
    return () => { gone = true; stop?.(); blop?.destroy(); setMoving(false) }
  }, [near, dataSaver, look])

  return (
    <span ref={box} className={`blop-friend ${near ? 'is-here' : ''} ${className}`.trim()} aria-hidden="true">
      {near && !moving && <img src={STILLS[look]} alt="" decoding="async" fetchPriority="low" draggable="false" />}
      <span ref={stage} className="blop-friend-stage" />
    </span>
  )
}
