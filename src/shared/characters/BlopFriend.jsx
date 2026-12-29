/**
 * Blop, the green friend, standing where the page puts it. It waves when it
 * comes into view and then stands still, and again if someone comes back to it.
 *
 * Tap it and it waves, jumps or giggles, and laughs if you keep tapping, with
 * small sounds. A speaker button comes up beside it for a while after a tap: it
 * is the quiz sound switch, so Settings and the quizzes agree with it. Blop is
 * play, so it never stands on a page that asks a question.
 *
 * In the main page photo its place moves when a tablet is turned: it walks
 * there along the table (index.css says from how far: --blop-walk).
 *
 * It costs the page nothing it is waiting for:
 *   • nothing is asked for until the page itself has loaded and gone quiet, and
 *     only once Blop's place is near the screen;
 *   • a small still picture comes first, then the parts that move;
 *   • only the still picture is shown to someone who has asked for less
 *     movement, is saving data, or is on a very slow link. It takes no taps;
 *   • it stops when it is scrolled away.
 *
 * The caller gives it a box of its own (className), so nothing on the page
 * shifts when it arrives.
 */
import { useEffect, useRef, useState } from 'react'
import { useDataSaver } from '../../contexts/DataSaverContext'
import Icon from '../components/Icon'
import { Volume2, VolumeX } from '../components/icons'
import { playInView, staysStill, useComesNear } from './friendArrival'

// Each is the first picture of the move it stands in for, in the same box, so
// the moving Blop takes its place without a jump.
const STILLS = {
  photo: '/images/characters/friends/blop-photo.webp',
  page: '/images/characters/friends/blop-page.webp',
}
const SPEAKER_STAYS = 6000

/** How far to the right and down of its place a walk begins, in widths of its box. */
const walkFrom = (box) => {
  const [right, down] = getComputedStyle(box).getPropertyValue('--blop-walk').trim().split(/\s+/).map(Number)
  return [right || 0.78, down || 0.125]
}

/** @param {'photo'|'page'} props.look  in the main page photo, or on a page. */
export default function BlopFriend({ look = 'page', className = '' }) {
  const box = useRef(null)
  const stage = useRef(null)
  const friend = useRef(null)
  const turned = useRef(false)
  const { dataSaver } = useDataSaver()
  const near = useComesNear(box)
  const [moving, setMoving] = useState(false)
  const [speaker, setSpeaker] = useState(null) // null, or whether the sounds are off
  const [taps, setTaps] = useState(0)
  const walks = look === 'photo'

  useEffect(() => {
    if (!walks) return undefined
    const upright = window.matchMedia?.('(orientation: portrait)')
    const onTurn = () => {
      turned.current = true
      friend.current?.walkIn(() => walkFrom(box.current))
    }
    upright?.addEventListener?.('change', onTurn)
    return () => upright?.removeEventListener?.('change', onTurn)
  }, [walks])

  useEffect(() => {
    if (!near || dataSaver || staysStill()) return undefined
    let gone = false
    let stop = null
    import('./blop/blopPlayer.js')
      .then(({ createBlop }) => createBlop(stage.current, look))
      .then((blop) => {
        if (gone) { blop.destroy(); return }
        friend.current = blop
        setMoving(true)
        // First seen because the tablet was turned: it walks in, too.
        if (turned.current) blop.walkIn(() => walkFrom(box.current))
        stop = playInView(box.current, blop)
      })
      .catch(() => { /* the still picture stays */ })
    return () => { gone = true; stop?.(); friend.current?.destroy(); friend.current = null; setMoving(false); setSpeaker(null) }
  }, [near, dataSaver, look])

  useEffect(() => {
    if (!taps) return undefined
    const timer = setTimeout(() => setSpeaker(null), SPEAKER_STAYS)
    return () => clearTimeout(timer)
  }, [taps])

  const answer = (muted) => { setSpeaker(muted); setTaps((n) => n + 1) }

  return (
    <span ref={box} className={`blop-friend ${near ? 'is-here' : ''} ${className}`.trim()}>
      {near && !moving && <img src={STILLS[look]} alt="" decoding="async" fetchPriority="low" draggable="false" />}
      <span ref={stage} className="blop-friend-stage" aria-hidden="true" />
      {moving && (
        <button
          type="button"
          className="blop-friend-tap"
          aria-label="Blop, the ZedExams friend. Tap to make it move"
          onClick={() => { friend.current?.tap(); answer(friend.current?.isMuted() ?? false) }}
        />
      )}
      {speaker !== null && (
        <button
          type="button"
          className="blop-friend-sound"
          aria-label="Mute sounds"
          aria-pressed={speaker}
          title={speaker ? 'Sounds are off. Tap to turn them on' : 'Sounds are on. Tap to turn them off'}
          onClick={() => answer(friend.current?.toggleMute() ?? speaker)}
        >
          <Icon as={speaker ? VolumeX : Volume2} size="xs" />
        </button>
      )}
    </span>
  )
}
