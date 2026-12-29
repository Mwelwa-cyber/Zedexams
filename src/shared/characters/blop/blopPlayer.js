/**
 * Draws a moving Blop into an element. Loaded on its own, after the page
 * (see BlopFriend.jsx), together with the drawings, which are a data file so
 * that the service worker does not put them in every visitor's first install.
 */
import { FigureDrawings, FigureMove } from '../drawnFigureCore.js'
import { BLOP_LOOKS, bagAt } from './blopMovesCore.js'
import drawingsUrl from './blopDrawings.json?url'

const SVG = 'http://www.w3.org/2000/svg'
const BAG = { ink: '#06180a', leather: '#c2552f', shade: '#9c3f20', stitch: '#ea8a62', buckle: '#ffc857' }
// Back to front. The third name is the shape a layer is kept inside.
const LAYERS = [
  ['ink', 'ink'], ['a', 'a'], ['d', 'd'], ['b', 'b'], ['h', 'h'],
  ['eLo', 'ink'], ['eLw', 'white'], ['eLk', 'pupil', 'eLw'], ['eLs', 'white', 'eLw'],
  ['eRo', 'ink'], ['eRw', 'white'], ['eRk', 'pupil', 'eRw'], ['eRs', 'white', 'eRw'],
  ['bL', 'brow'], ['bR', 'brow'], ['mo', 'ink'], ['mm', 'mouth'], ['mt', 'tongue', 'mm'],
]
// After a pause (another tab, a busy phone) carry on, rather than jump ahead.
const LONGEST_STEP = 1 / 15

let drawingsPromise = null
function loadDrawings() {
  drawingsPromise ??= fetch(drawingsUrl)
    .then((res) => { if (!res.ok) throw new Error(`Blop drawings: ${res.status}`); return res.json() })
    .then((raw) => new FigureDrawings(raw))
    .catch((err) => { drawingsPromise = null; throw err })
  return drawingsPromise
}

const breathe = () => new Promise((done) => { setTimeout(done, 0) })

function el(parent, name, attrs = {}) {
  const node = document.createElementNS(SVG, name)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  parent.appendChild(node)
  return node
}

function build(colours, id) {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '-10 -10 940 940')
  svg.style.cssText = 'display:block;width:100%;height:100%;overflow:visible'
  const paths = []
  const clip = (shape) => { paths.push([el(el(svg, 'clipPath', { id: `${id}-${shape}` }), 'path'), shape]) }
  ;['eLw', 'eRw', 'mm', 'ink'].forEach(clip)
  for (const [shape, colour, inside] of LAYERS) {
    const attrs = { fill: colours[colour] }
    if (shape === 'a') attrs['fill-rule'] = 'evenodd'
    if (inside) attrs['clip-path'] = `url(#${id}-${inside})`
    paths.push([el(svg, 'path', attrs), shape])
  }
  const strapBox = el(svg, 'g', { 'clip-path': `url(#${id}-ink)`, fill: 'none', 'stroke-linecap': 'round' })
  const straps = [[BAG.ink, 42], [BAG.leather, 25]].map(([stroke, width]) => el(strapBox, 'path', { stroke, 'stroke-width': width }))
  const bag = el(svg, 'g')
  const edge = { stroke: BAG.ink, 'stroke-width': 13 }
  el(bag, 'path', { d: 'M-84 -14H84Q98 -14 98 4V92Q98 124 66 124H-66Q-98 124 -98 92V4Q-98 -14 -84 -14Z', fill: BAG.leather, ...edge })
  el(bag, 'path', { d: 'M-92 92V60H92V92Q92 118 66 118H-66Q-92 118 -92 92Z', fill: BAG.shade })
  el(bag, 'path', { d: 'M-84 -14H84Q98 -14 98 4V26Q98 66 56 66H-56Q-98 66 -98 26V4Q-98 -14 -84 -14Z', fill: BAG.leather, ...edge })
  el(bag, 'path', { d: 'M-78 4Q-78 0 -70 0H40', fill: 'none', stroke: BAG.stitch, 'stroke-width': 9, 'stroke-linecap': 'round' })
  el(bag, 'rect', { x: -17, y: 42, width: 34, height: 42, rx: 9, fill: BAG.buckle, stroke: BAG.ink, 'stroke-width': 10 })
  return { svg, paths, straps, bag }
}

let made = 0

/**
 * @param {HTMLElement} host      emptied by destroy()
 * @param {'photo'|'page'} look
 * @returns {Promise<{play: Function, pause: Function, destroy: Function}>}
 */
export async function createBlop(host, look) {
  const { move, colours } = BLOP_LOOKS[look]
  const drawings = await loadDrawings()
  const figure = new FigureMove(drawings, move)
  // One pose at a time, so a slow phone never stops answering taps for it.
  for (const pose of figure.poses) { drawings.prepare(pose); await breathe() }

  const { svg, paths, straps, bag } = build(colours, `blop-${++made}`)
  const draw = (t) => {
    const shapes = figure.shapes(figure.pose(t))
    for (const [node, shape] of paths) node.setAttribute('d', shapes[shape])
    const hang = bagAt(figure, t)
    for (const strap of straps) strap.setAttribute('d', hang.strap)
    bag.setAttribute('transform', hang.bag)
  }
  draw(0)
  host.appendChild(svg)

  let frame = 0
  let last = 0
  let t = 0
  const tick = (now) => {
    t += Math.min(LONGEST_STEP, (now - last) / 1000)
    last = now
    draw(Math.min(t, figure.length))
    frame = t < figure.length ? requestAnimationFrame(tick) : 0
  }
  return {
    /** Carries on from where it was paused, or starts again once it has finished. */
    play() {
      if (frame) return
      if (t >= figure.length) t = 0
      last = performance.now()
      frame = requestAnimationFrame(tick)
    },
    pause() { cancelAnimationFrame(frame); frame = 0 },
    destroy() { cancelAnimationFrame(frame); frame = 0; svg.remove() },
  }
}
