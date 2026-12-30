/**
 * Puff on its own stage, big enough to act a verb out (puffVerbsCore.js), or one
 * of its other acts. Changes from one verb to the next without leaving the stage.
 */
import { CLOSE, STAGE, VERB_PROPS, verbLayers, verbShapes } from './puffVerbsCore.js'
import { el } from '../svgPart.js'

const SVG = 'http://www.w3.org/2000/svg'
const LONGEST_STEP = 1 / 15
const GOING = 0.2 // back to standing, before the next verb
let made = 0

function paint(into, layers, id) {
  const paths = []
  const props = []
  for (const shape of new Set(layers.map((l) => l.inside).filter(Boolean))) paths.push([el(el(into, 'clipPath', { id: `${id}-${shape}` }), 'path'), shape])
  for (const l of layers) {
    if (l.prop) {
      const group = el(into, 'g')
      group.innerHTML = VERB_PROPS[l.prop]
      props.push([group, l.prop])
      continue
    }
    paths.push([el(into, 'path', {
      fill: l.fill, 'fill-rule': l.evenodd && 'evenodd', 'clip-path': l.inside && `url(#${id}-${l.inside})`,
      ...(l.stroke && { stroke: l.stroke, 'stroke-width': l.width, 'stroke-linejoin': 'round', 'stroke-linecap': l.cap ?? 'round' }),
    }), l.shape])
  }
  return { paths, props }
}

export function createPuffStage(host, first, voice = () => null, close = false) {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', close ? CLOSE : STAGE)
  svg.style.cssText = 'display:block;width:100%;height:100%;overflow:visible'
  host.appendChild(svg)
  let name = first
  let parts = null
  let whole = null
  let shadow = null
  const build = () => {
    svg.textContent = ''
    const id = `stage-${++made}`
    const layers = verbLayers(name)
    shadow = el(svg, 'path', { fill: '#2b2f55', opacity: 0.2 })
    const ground = paint(svg, layers.ground, id)
    whole = el(svg, 'g')
    const puff = paint(whole, layers.puff, id)
    const air = paint(svg, layers.air, id)
    parts = { paths: [...ground.paths, ...puff.paths, ...air.paths], props: puff.props }
  }
  let t = 0
  let going = 0 // seconds left of this verb, when another waits
  let waits = null
  const draw = () => {
    const shapes = verbShapes(name, t, voice(), waits ? going / GOING : 1)
    for (const [node, shape] of parts.paths) node.setAttribute('d', shapes[shape] ?? '')
    for (const [node, prop] of parts.props) node.setAttribute('transform', shapes.props[prop])
    whole.setAttribute('transform', shapes.whole)
    shadow.setAttribute('d', shapes.shadow)
  }
  build()
  draw()
  let frame = 0
  let last = 0
  const tick = (now) => {
    const dt = Math.min(LONGEST_STEP, (now - last) / 1000)
    last = now
    t += dt
    if (waits && (going -= dt) <= 0) { name = waits; waits = null; t = 0; build() }
    draw()
    frame = requestAnimationFrame(tick)
  }
  const play = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick) } }
  const pause = () => { cancelAnimationFrame(frame); frame = 0 }
  return {
    play,
    pause,
    talk: play,
    /** On to another verb. */
    to(next) { waits = next; going = GOING; play() },
    destroy() { pause(); svg.remove() },
  }
}
