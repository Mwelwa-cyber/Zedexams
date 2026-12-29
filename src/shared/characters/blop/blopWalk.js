/**
 * Draws Blop walking to its place (blopWalkCore.js) into an element. Loaded on
 * its own the first time a tablet is turned, so nobody else downloads it.
 */
import { drawParts } from '../puff/puffParts.js'
import { el } from '../svgPart.js'
import { addBag, addStrap } from './blopBag.js'
import { planWalk, walkLayers } from './blopWalkCore.js'

const SVG = 'http://www.w3.org/2000/svg'
let made = 0

/**
 * @param {HTMLElement} host
 * @param {object} colours  the colours of the drawn Blop it takes over from
 * @param {number} far  how far to the right of its place it sets off, in units of the 940 wide picture
 * @returns {{length: number, leftToGo: Function, draw: Function, remove: Function}}
 */
export function createWalk(host, colours, far) {
  const walk = planWalk(far)
  const id = `blop-walk-${++made}`
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '-10 -10 940 940')
  svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible'
  const whole = el(svg, 'g')
  const [below, face] = walkLayers(colours)
  const { paths } = drawParts(whole, below, id)
  const straps = addStrap(whole, `${id}-body`)
  paths.push(...drawParts(whole, face, id).paths)
  const bag = addBag(whole)
  const draw = (t) => {
    const shapes = walk.shapes(t)
    for (const [node, shape] of paths) node.setAttribute('d', shapes[shape])
    for (const strap of straps) strap.setAttribute('d', shapes.strap)
    bag.setAttribute('transform', shapes.bag)
    whole.setAttribute('transform', shapes.whole)
  }
  draw(0)
  host.appendChild(svg)
  return {
    length: walk.length,
    leftToGo: walk.leftToGo,
    draw,
    /** Melts into the drawn Blop, which is already standing underneath. */
    remove() {
      svg.style.transition = 'opacity .11s linear'
      svg.style.opacity = 0
      setTimeout(() => svg.remove(), 130)
    },
  }
}
