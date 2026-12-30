/**
 * Draws a moving Zing into an element. Loaded on its own (see ZingFriend.jsx),
 * together with its drawings.
 */
import { FigureMove } from '../drawnFigureCore.js'
import { addFigure, drawingsFrom, drawnSvg, prepare } from '../drawnFigureParts.js'
import { el } from '../svgPart.js'
import { ZING_HOLDS } from './zingHolds.js'
import { ZING_ACTS, ZING_COLOURS, heldAt, shadowOf, swingArm } from './zingMovesCore.js'
import drawingsUrl from './zingDrawings.json?url'

// After a pause (another tab, a busy phone) carry on, rather than jump ahead.
const LONGEST_STEP = 1 / 15

export const loadDrawings = drawingsFrom(drawingsUrl)
let made = 0

/**
 * @param {HTMLElement} host  emptied by destroy()
 * @param {keyof typeof ZING_ACTS} name
 * @param {(keyof typeof ZING_ACTS)[]} next  moves it may turn to later (see turnTo)
 * @param {() => object|null} voice  how its face is while it speaks (guidedLessons/player/talk.js)
 */
export async function createZing(host, name, next = [], voice = () => null) {
  const act = ZING_ACTS[name]
  const drawings = await loadDrawings()
  let figure = new FigureMove(drawings, act)
  await prepare(drawings, figure.poses)

  const svg = drawnSvg()
  const shadow = el(svg, 'ellipse', { fill: '#2b2f55', opacity: 0.2 })
  const paint = addFigure(svg, ZING_COLOURS, `zing-${++made}`)
  const held = (act.holds ?? []).map(([part]) => { const g = el(svg, 'g'); g.innerHTML = ZING_HOLDS[part]; return g })
  const draw = (t) => {
    const said = voice()
    const pose = figure.pose(t, said)
    const { swing } = figure.move
    paint(swing ? swingArm(figure.shapes(pose), pose, swing(t)) : figure.shapes(pose))
    for (const [k, v] of Object.entries(shadowOf(pose))) shadow.setAttribute(k, v)
    heldAt(act, pose, t).forEach((place, i) => held[i].setAttribute('transform', place))
    return Boolean(said)
  }
  draw(0)
  host.appendChild(svg)

  const waiting = act.loopFrom === undefined ? null : figure
  let t = 0
  let frame = 0
  let last = 0
  let talks = false
  let drawn = 0
  function tick(now) {
    frame = 0
    t += Math.min(LONGEST_STEP, (now - last) / 1000)
    // A move that waits for an answer goes round again.
    if (t > figure.length) t = figure === waiting ? act.loopFrom + (t - figure.length) : figure.length
    last = now
    // Standing and speaking, 30 pictures a second is enough.
    if (t < figure.length || !talks || now - drawn > 30) { drawn = now; talks = draw(t) }
    if (t < figure.length || talks) frame = requestAnimationFrame(tick)
  }
  const pause = () => { cancelAnimationFrame(frame); frame = 0 }
  // Made ready behind the first move, which nobody should wait for.
  prepare(drawings, new Set(next.flatMap((n) => ZING_ACTS[n].plan.map(([pose]) => pose))))
  return {
    play() { if (!frame && t < figure.length) { last = performance.now(); frame = requestAnimationFrame(tick) } },
    pause,
    /** It has begun to speak. */
    talk() { talks = true; if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick) } },
    /** Straight from what it is doing into another move. Only for moves that hold nothing. */
    turnTo(other) { pause(); figure = new FigureMove(drawings, ZING_ACTS[other]); t = 0; this.play() },
    /** Out of sight: it moves again the next time it is seen. */
    leave() { pause(); t = 0; draw(0) },
    destroy() { pause(); svg.remove() },
  }
}
