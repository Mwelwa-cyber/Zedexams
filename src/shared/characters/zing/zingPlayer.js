/**
 * Draws a moving Zing into an element. Loaded on its own (see ZingFriend.jsx),
 * together with its drawings.
 */
import { FigureMove } from '../drawnFigureCore.js'
import { addFigure, drawingsFrom, drawnSvg, prepare } from '../drawnFigureParts.js'
import { el } from '../svgPart.js'
import { ZING_HOLDS } from './zingHolds.js'
import { ZING_ACTS, ZING_COLOURS, heldAt, shadowOf } from './zingMovesCore.js'
import drawingsUrl from './zingDrawings.json?url'

// After a pause (another tab, a busy phone) carry on, rather than jump ahead.
const LONGEST_STEP = 1 / 15

const loadDrawings = drawingsFrom(drawingsUrl)
let made = 0

/**
 * @param {HTMLElement} host  emptied by destroy()
 * @param {keyof typeof ZING_ACTS} name
 */
export async function createZing(host, name) {
  const act = ZING_ACTS[name]
  const drawings = await loadDrawings()
  const figure = new FigureMove(drawings, act)
  await prepare(drawings, figure.poses)

  const svg = drawnSvg()
  const shadow = el(svg, 'ellipse', { fill: '#2b2f55', opacity: 0.2 })
  const paint = addFigure(svg, ZING_COLOURS, `zing-${++made}`)
  const held = (act.holds ?? []).map(([part]) => { const g = el(svg, 'g'); g.innerHTML = ZING_HOLDS[part]; return g })
  const draw = (t) => {
    const pose = figure.pose(t)
    paint(figure.shapes(pose))
    for (const [k, v] of Object.entries(shadowOf(pose))) shadow.setAttribute(k, v)
    heldAt(act, pose, t).forEach((place, i) => held[i].setAttribute('transform', place))
  }
  draw(0)
  host.appendChild(svg)

  let t = 0
  let frame = 0
  let last = 0
  function tick(now) {
    frame = 0
    t = Math.min(figure.length, t + Math.min(LONGEST_STEP, (now - last) / 1000))
    last = now
    draw(t)
    if (t < figure.length) frame = requestAnimationFrame(tick)
  }
  const pause = () => { cancelAnimationFrame(frame); frame = 0 }
  return {
    play() { if (!frame && t < figure.length) { last = performance.now(); frame = requestAnimationFrame(tick) } },
    pause,
    /** Out of sight: it moves again the next time it is seen. */
    leave() { pause(); t = 0; draw(0) },
    destroy() { pause(); svg.remove() },
  }
}
