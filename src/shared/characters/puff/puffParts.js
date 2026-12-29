/**
 * Puts the parts of puffFigureCore.js into an SVG group. Puff is drawn with
 * them, and so is Blop while it walks (blop/blopWalk.js).
 */
import { el } from '../svgPart.js'
import { PROPS } from './puffFigureCore.js'

/** @returns the paths, each with the name of its shape, and the groups that hold a prop */
export function drawParts(whole, layers, id) {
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
  return { paths, props }
}
