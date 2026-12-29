/**
 * The SVG a drawn figure is painted into (Blop, Zing), and the loading of its
 * drawings: a data file, so that the service worker does not put it in every
 * visitor's first install.
 */
import { FigureDrawings } from './drawnFigureCore.js'
import { el } from './svgPart.js'

const SVG = 'http://www.w3.org/2000/svg'
// Back to front. The third name is the shape a layer is kept inside.
const LAYERS = [
  ['ink', 'ink'], ['a', 'a'], ['d', 'd'], ['b', 'b'], ['h', 'h'],
  ['eLo', 'ink'], ['eLw', 'white'], ['eLk', 'pupil', 'eLw'], ['eLs', 'white', 'eLw'],
  ['eRo', 'ink'], ['eRw', 'white'], ['eRk', 'pupil', 'eRw'], ['eRs', 'white', 'eRw'],
  ['bL', 'brow'], ['bR', 'brow'], ['mo', 'ink'], ['mm', 'mouth'], ['mt', 'tongue', 'mm'],
  ['me', 'teeth', 'mm'],
]

/** An empty picture, 940 units wide, that fills its host and may draw past its edges. */
export function drawnSvg() {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '-10 -10 940 940')
  svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible'
  return svg
}

/**
 * Adds a figure's layers to an SVG. Returns draw(shapes), which paints one
 * picture of it (FigureMove.shapes).
 */
export function addFigure(svg, colours, id) {
  const paths = []
  const clip = (shape) => { paths.push([el(el(svg, 'clipPath', { id: `${id}-${shape}` }), 'path'), shape]) }
  ;['eLw', 'eRw', 'mm', 'ink'].forEach(clip)
  for (const [shape, colour, inside] of LAYERS) {
    if (!colours[colour]) continue
    const attrs = { fill: colours[colour] }
    if (shape === 'a') attrs['fill-rule'] = 'evenodd'
    if (inside) attrs['clip-path'] = `url(#${id}-${inside})`
    paths.push([el(svg, 'path', attrs), shape])
  }
  return (shapes) => { for (const [node, shape] of paths) node.setAttribute('d', shapes[shape]) }
}

/** Fetches drawings once, however many of the figure are on the page. Tries again after a failure. */
export function drawingsFrom(url) {
  let promise = null
  return () => {
    promise ??= fetch(url)
      .then((res) => { if (!res.ok) throw new Error(`${url}: ${res.status}`); return res.json() })
      .then((raw) => new FigureDrawings(raw))
      .catch((err) => { promise = null; throw err })
    return promise
  }
}

export const breathe = () => new Promise((done) => { setTimeout(done, 0) })

/** Makes poses ready one at a time, so a slow phone never stops answering taps for it. */
export async function prepare(drawings, poses) {
  for (const pose of poses) { drawings.prepare(pose); await breathe() }
}
