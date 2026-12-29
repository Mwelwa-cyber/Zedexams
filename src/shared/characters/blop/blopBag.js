/** Blop's school bag and its strap, for the drawn Blop and for the walking one. */
import { el } from '../svgPart.js'

const BAG = { ink: '#06180a', leather: '#c2552f', shade: '#9c3f20', stitch: '#ea8a62', buckle: '#ffc857' }

/** The strap's two lines (dark, then leather), kept inside a clip path. */
export function addStrap(parent, clip) {
  const box = el(parent, 'g', { 'clip-path': `url(#${clip})`, fill: 'none', 'stroke-linecap': 'round' })
  return [[BAG.ink, 42], [BAG.leather, 25]].map(([stroke, width]) => el(box, 'path', { stroke, 'stroke-width': width }))
}

export function addBag(parent) {
  const bag = el(parent, 'g')
  const edge = { stroke: BAG.ink, 'stroke-width': 13 }
  el(bag, 'path', { d: 'M-84 -14H84Q98 -14 98 4V92Q98 124 66 124H-66Q-98 124 -98 92V4Q-98 -14 -84 -14Z', fill: BAG.leather, ...edge })
  el(bag, 'path', { d: 'M-92 92V60H92V92Q92 118 66 118H-66Q-92 118 -92 92Z', fill: BAG.shade })
  el(bag, 'path', { d: 'M-84 -14H84Q98 -14 98 4V26Q98 66 56 66H-56Q-98 66 -98 26V4Q-98 -14 -84 -14Z', fill: BAG.leather, ...edge })
  el(bag, 'path', { d: 'M-78 4Q-78 0 -70 0H40', fill: 'none', stroke: BAG.stitch, 'stroke-width': 9, 'stroke-linecap': 'round' })
  el(bag, 'rect', { x: -17, y: 42, width: 34, height: 42, rx: 9, fill: BAG.buckle, stroke: BAG.ink, 'stroke-width': 10 })
  return bag
}
