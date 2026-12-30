import { useEffect, useRef } from 'react'
import { createPuff } from '../../../shared/characters/puff/puffPlayer.js'
import { talk } from '../lib/theGuide'

const wantsStill = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)

/** Puff in one of its acts, with its lips going along with its voice. `said` changes with every new line. */
export default function PuffFigure({ act, said = '', className }) {
  const host = useRef(null)
  const puff = useRef(null)
  useEffect(() => {
    const still = wantsStill()
    puff.current = createPuff(host.current, act, { voice: talk.mouthOf('puff'), still: still && act !== 'stand' })
    if (!still) puff.current.play()
    return () => { puff.current.destroy(); puff.current = null }
  }, [act])
  useEffect(() => { if (said) puff.current?.talk() }, [said, act])
  return <span ref={host} className={className} aria-hidden="true" />
}

const face = (blink, lean) => ({ share: 0, wide: 0.96, open: 0, nod: 0, lean: 0, brow: 0, feeler: lean, blink })

/** Puff in the corner: it stands, and blinks now and then. */
export function PuffResting({ className }) {
  const host = useRef(null)
  useEffect(() => {
    let from = 0
    let twice = false
    let timer = 0
    const puff = createPuff(host.current, 'stand', {
      voice: () => {
        const t = (performance.now() - from) / 1000
        return from && t < 1.1 ? face(t < 0.14 || (twice && t > 0.3 && t < 0.44), Math.sin((t / 1.1) * Math.PI * 2) * (1 - t / 1.1)) : null
      },
    })
    const wait = () => {
      timer = setTimeout(() => {
        if (!document.hidden) { from = performance.now(); twice = Math.random() < 0.3; puff.talk() }
        wait()
      }, 1800 + Math.random() * 2400)
    }
    if (!wantsStill()) wait()
    return () => { clearTimeout(timer); puff.destroy() }
  }, [])
  return <span ref={host} className={className} aria-hidden="true" />
}
