/**
 * Blop, where the page puts it, with lips that follow its voice and a blink now
 * and then. A small still picture stands there first, and stays for anyone who
 * asked for less movement, is saving data or is on a very slow link.
 *
 * It is one Blop: `flyIn` brings it through the air from the place where it was
 * last seen, so a child sees it move and not a second one appear.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useDataSaver } from '../../../contexts/DataSaverContext'
import { staysStill } from '../../../shared/characters/friendArrival'
import { blopMouth } from '../lib/blopVoice.js'

const STILL = '/images/characters/friends/blop-page.webp'
const idle = { from: -9, twice: false }
function idling() {
  const t = performance.now() / 1000 - idle.from
  if (t > 1.1) return null
  return { share: 0, wide: 0.96, open: 0, nod: 0, lean: 0, brow: 0, feeler: Math.sin((t / 1.1) * Math.PI * 2) * (1 - t / 1.1), blink: t < 0.14 || (idle.twice && t > 0.3 && t < 0.44) }
}

let lastPlace = null // { at, box }: where Blop stood, and when
/** For the Blop another part of the page draws (the greeting on Home). */
export const leaveFrom = (el) => { const box = el?.getBoundingClientRect(); if (box?.width) lastPlace = { at: performance.now(), box } }

function fly(el, from) {
  const to = el.getBoundingClientRect()
  if (!to.width || !el.animate) return false
  const [x, y, s] = [from.left + from.width / 2 - to.left - to.width / 2, from.bottom - to.bottom, from.width / to.width]
  const far = Math.hypot(x, y)
  if (far < 12) return false
  const up = Math.min(120, 40 + far * 0.18)
  el.animate([
    { transform: `translate(${x}px,${y}px) scale(${s})`, easing: 'cubic-bezier(.3,0,.6,1)' },
    { transform: `translate(${x}px,${y}px) scale(${s * 1.04},${s * 0.9})`, offset: 0.16, easing: 'cubic-bezier(.2,.7,.5,1)' },
    { transform: `translate(${x * 0.45}px,${y * 0.45 - up}px) scale(${(s + 1) / 2})`, offset: 0.55, easing: 'cubic-bezier(.5,0,.8,.4)' },
    { transform: 'none', offset: 0.88, easing: 'ease-out' },
    { transform: 'scale(1.05,.93)', offset: 0.94 },
    { transform: 'none' },
  ], { duration: 760 })
  return true
}

/**
 * @param {{current: object|null}} props.friend  gets the moving Blop (blopPlayer.js), or stays null
 * @param {boolean} props.walks    it walks in from the right edge of the screen the first time
 * @param {() => void} props.onHere  it stands in its place and may begin to speak
 */
export default function BlopFigure({ friend, walks = false, flyIn = false, onHere }) {
  const box = useRef(null)
  const stage = useRef(null)
  const still = useRef(null)
  const { dataSaver } = useDataSaver()
  const calm = dataSaver || staysStill()
  const here = useRef(onHere)
  useEffect(() => { here.current = onHere }, [onHere])

  useLayoutEffect(() => {
    const el = box.current
    if (flyIn && lastPlace && performance.now() - lastPlace.at < 1500 && !staysStill()) fly(el, lastPlace.box)
    return () => leaveFrom(el)
  }, [flyIn])

  useEffect(() => {
    if (calm) { here.current?.(); return undefined }
    let gone = false
    let blop = null
    let blinks = 0
    import('../../../shared/characters/blop/blopPlayer.js')
      .then(({ createBlop }) => createBlop(stage.current, 'page', () => blopMouth() ?? idling()))
      .then((made) => {
        if (gone) { made.destroy(); return }
        blop = made
        friend.current = made
        still.current?.setAttribute('hidden', '')
        if (walks) {
          made.walkIn(() => {
            const r = box.current.getBoundingClientRect()
            return [Math.min(1.5, Math.max(0.5, (window.innerWidth - r.left) / (r.width || 1))), 0]
          }, () => { if (!gone) here.current?.() })
        } else { made.play(); here.current?.() }
        blinks = setInterval(() => {
          if (document.hidden || Math.random() < 0.35) return
          Object.assign(idle, { from: performance.now() / 1000, twice: Math.random() < 0.3 })
          made.talk()
        }, 2000)
      })
      .catch(() => { if (!gone) here.current?.() /* the still picture stays */ })
    return () => { gone = true; clearInterval(blinks); if (friend.current === blop) friend.current = null; blop?.destroy() }
  }, [calm, walks, friend])

  return (
    <span ref={box} className="blopw-figure" aria-hidden="true">
      <span className="blopw-figure-box">
        <img ref={still} src={STILL} alt="" draggable="false" />
        <span ref={stage} className="blopw-stage" />
      </span>
    </span>
  )
}
