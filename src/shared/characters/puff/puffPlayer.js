/**
 * Draws a moving Puff into an element. Loaded on its own, after the page (see
 * PuffFriend.jsx): one small file for every act, with no pictures.
 */
import { PUFF_ACTS, actLength } from './puffActsCore.js'
import { puffBox, puffLayers, puffShapes } from './puffFigureCore.js'
import { drawParts } from './puffParts.js'
import { el } from '../svgPart.js'

const SVG = 'http://www.w3.org/2000/svg'
// After a pause (another tab, a busy phone) carry on, rather than jump ahead.
const LONGEST_STEP = 1 / 15

function build(act, id) {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', puffBox(act))
  svg.style.cssText = 'display:block;width:100%;height:100%;overflow:visible'
  el(svg, 'path', { fill: '#2b2f55', opacity: 0.2, d: 'M200 874a252 26 0 1 0 504 0a252 26 0 1 0 -504 0Z' })
  const whole = el(svg, 'g')
  const { paths, props } = drawParts(whole, puffLayers(act), id)
  return { svg, whole, paths, props }
}

let made = 0

/**
 * @param {HTMLElement} host  emptied by destroy()
 * @param {keyof typeof PUFF_ACTS} name
 * @param {{still?: boolean, voice?: () => object|null}} options  still: one picture that shows what the
 *   act is about. voice: how its face is while it speaks (guidedLessons/player/talk.js)
 * @returns {{play: Function, pause: Function, destroy: Function}}
 */
export function createPuff(host, name, { still = false, voice = () => null } = {}) {
  const act = PUFF_ACTS[name]
  const length = actLength(act)
  const { svg, whole, paths, props } = build(act, `puff-${++made}`)
  const draw = (t) => {
    const said = voice()
    const shapes = puffShapes(act, t, said)
    for (const [node, shape] of paths) node.setAttribute('d', shapes[shape])
    for (const [node, prop] of props) node.setAttribute('transform', shapes.props[prop])
    whole.setAttribute('transform', shapes.whole)
    return Boolean(said)
  }
  draw(still ? act.still ?? length : 0)
  host.appendChild(svg)

  let frame = 0
  let last = 0
  let t = 0
  let talks = false
  let drawn = 0
  const tick = (now) => {
    t += Math.min(LONGEST_STEP, (now - last) / 1000)
    last = now
    // Standing and speaking, 30 pictures a second is enough.
    if (t < length || !talks || now - drawn > 30) { drawn = now; talks = draw(Math.min(t, length)) }
    frame = t < length || talks ? requestAnimationFrame(tick) : 0
  }
  return {
    /** It has begun to speak. */
    talk() { talks = true; if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick) } },
    /** Moves once, from where it was paused. Then it keeps still while the child reads, until it has left the screen. */
    play() {
      if (frame || still || t >= length) return
      last = performance.now()
      frame = requestAnimationFrame(tick)
    },
    pause() { cancelAnimationFrame(frame); frame = 0 },
    /** It is off the screen: ready to move again when it comes back. */
    leave() { if (!still) { t = 0; draw(0) } },
    destroy() { cancelAnimationFrame(frame); frame = 0; svg.remove() },
  }
}
