/**
 * Draws a moving Puff into an element. Loaded on its own, after the page (see
 * PuffFriend.jsx): one small file for every act, with no pictures.
 */
import { PUFF_ACTS, actLength } from './puffActsCore.js'
import { PROPS, puffBox, puffLayers, puffShapes } from './puffFigureCore.js'

const SVG = 'http://www.w3.org/2000/svg'
// After a pause (another tab, a busy phone) carry on, rather than jump ahead.
const LONGEST_STEP = 1 / 15

function el(parent, name, attrs = {}) {
  const node = document.createElementNS(SVG, name)
  for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, v)
  parent.appendChild(node)
  return node
}

function build(act, id) {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', puffBox(act))
  svg.style.cssText = 'display:block;width:100%;height:100%;overflow:visible'
  el(svg, 'path', { fill: '#2b2f55', opacity: 0.2, d: 'M200 874a252 26 0 1 0 504 0a252 26 0 1 0 -504 0Z' })
  const whole = el(svg, 'g')
  const layers = puffLayers(act)
  const paths = []
  const props = []
  for (const shape of new Set(layers.map((l) => l.inside).filter(Boolean))) {
    paths.push([el(el(whole, 'clipPath', { id: `${id}-${shape}` }), 'path'), shape])
  }
  for (const layer of layers) {
    if (layer.prop) {
      const group = el(whole, 'g')
      group.innerHTML = PROPS[layer.prop]
      props.push([group, layer.prop])
      continue
    }
    paths.push([el(whole, 'path', {
      fill: layer.fill,
      'fill-rule': layer.evenodd && 'evenodd',
      'clip-path': layer.inside && `url(#${id}-${layer.inside})`,
      ...(layer.stroke && {
        stroke: layer.stroke, 'stroke-width': layer.width, 'stroke-linejoin': 'round', 'stroke-linecap': layer.cap ?? 'round',
      }),
    }), layer.shape])
  }
  return { svg, whole, paths, props }
}

let made = 0

/**
 * @param {HTMLElement} host  emptied by destroy()
 * @param {keyof typeof PUFF_ACTS} name
 * @param {{still?: boolean}} options  still: one picture that shows what the act is about
 * @returns {{play: Function, pause: Function, destroy: Function}}
 */
export function createPuff(host, name, { still = false } = {}) {
  const act = PUFF_ACTS[name]
  const length = actLength(act)
  const { svg, whole, paths, props } = build(act, `puff-${++made}`)
  const draw = (t) => {
    const shapes = puffShapes(act, t)
    for (const [node, shape] of paths) node.setAttribute('d', shapes[shape])
    for (const [node, prop] of props) node.setAttribute('transform', shapes.props[prop])
    whole.setAttribute('transform', shapes.whole)
  }
  draw(still ? act.still ?? length : 0)
  host.appendChild(svg)

  let frame = 0
  let last = 0
  let t = 0
  const tick = (now) => {
    t += Math.min(LONGEST_STEP, (now - last) / 1000)
    last = now
    draw(Math.min(t, length))
    frame = t < length ? requestAnimationFrame(tick) : 0
  }
  return {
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
