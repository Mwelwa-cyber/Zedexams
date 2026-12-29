/**
 * Draws a moving Blop into an element. Loaded on its own, after the page
 * (see BlopFriend.jsx), together with the drawings, which are a data file so
 * that the service worker does not put them in every visitor's first install.
 */
import { FigureDrawings, FigureMove } from '../drawnFigureCore.js'
import { el } from '../svgPart.js'
import { isMuted, toggleMute } from '../../../utils/soundEffects.js'
import { addBag, addStrap } from './blopBag.js'
import { BLOP_LOOKS, BLOP_TAPS, bagAt } from './blopMovesCore.js'
import { hushBlop, playBlopSound } from './blopSounds.js'
import { createTaps } from './blopTapsCore.js'
import drawingsUrl from './blopDrawings.json?url'

const SVG = 'http://www.w3.org/2000/svg'
// Back to front. The third name is the shape a layer is kept inside.
const LAYERS = [
  ['ink', 'ink'], ['a', 'a'], ['d', 'd'], ['b', 'b'], ['h', 'h'],
  ['eLo', 'ink'], ['eLw', 'white'], ['eLk', 'pupil', 'eLw'], ['eLs', 'white', 'eLw'],
  ['eRo', 'ink'], ['eRw', 'white'], ['eRk', 'pupil', 'eRw'], ['eRs', 'white', 'eRw'],
  ['bL', 'brow'], ['bR', 'brow'], ['mo', 'ink'], ['mm', 'mouth'], ['mt', 'tongue', 'mm'],
]
// After a pause (another tab, a busy phone) carry on, rather than jump ahead.
const LONGEST_STEP = 1 / 15
// The picture is this wide: a walk is planned in the same units.
const PICTURE = 940
// A turned tablet needs a moment to lay the page out again. If the walk has
// still not arrived after the second time, Blop just stands in its new place.
const PAGE_TURNS = 450
const WALK_ARRIVES_WITHIN = 2500

let drawingsPromise = null
function loadDrawings() {
  drawingsPromise ??= fetch(drawingsUrl)
    .then((res) => { if (!res.ok) throw new Error(`Blop drawings: ${res.status}`); return res.json() })
    .then((raw) => new FigureDrawings(raw))
    .catch((err) => { drawingsPromise = null; throw err })
  return drawingsPromise
}

const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const breathe = () => wait(0)

function build(colours, id) {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '-10 -10 940 940')
  svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible'
  const paths = []
  const clip = (shape) => { paths.push([el(el(svg, 'clipPath', { id: `${id}-${shape}` }), 'path'), shape]) }
  ;['eLw', 'eRw', 'mm', 'ink'].forEach(clip)
  for (const [shape, colour, inside] of LAYERS) {
    const attrs = { fill: colours[colour] }
    if (shape === 'a') attrs['fill-rule'] = 'evenodd'
    if (inside) attrs['clip-path'] = `url(#${id}-${inside})`
    paths.push([el(svg, 'path', attrs), shape])
  }
  const straps = addStrap(svg, `${id}-ink`)
  const bag = addBag(svg)
  return { svg, paths, straps, bag }
}

let made = 0

/**
 * @param {HTMLElement} host      in Blop's own box (BlopFriend.jsx); emptied by destroy()
 * @param {'photo'|'page'} look
 */
export async function createBlop(host, look) {
  const { move, colours } = BLOP_LOOKS[look]
  const drawings = await loadDrawings()
  const figures = { greeting: new FigureMove(drawings, move) }
  // One pose at a time, so a slow phone never stops answering taps for it.
  const prepare = async (poses) => { for (const pose of poses) { drawings.prepare(pose); await breathe() } }
  await prepare(figures.greeting.poses)

  const { svg, paths, straps, bag } = build(colours, `blop-${++made}`)
  const drawFigure = (figure, t) => {
    const shapes = figure.shapes(figure.pose(t))
    for (const [node, shape] of paths) node.setAttribute('d', shapes[shape])
    const hang = bagAt(figure, t)
    for (const strap of straps) strap.setAttribute('d', hang.strap)
    bag.setAttribute('transform', hang.bag)
  }
  drawFigure(figures.greeting, 0)
  host.appendChild(svg)

  const taps = createTaps()
  // 'greeting', one of BLOP_TAPS, 'walk', 'turning' while a walk is fetched, or null at rest.
  let doing = 'greeting'
  let t = 0
  let frame = 0
  let last = 0
  let inView = false
  let walk = null
  let walks = 0
  let ready = false

  const run = () => { if (!frame && inView) { last = performance.now(); frame = requestAnimationFrame(tick) } }
  const stop = () => { cancelAnimationFrame(frame); frame = 0 }
  const start = (name) => {
    figures[name] ??= new FigureMove(drawings, BLOP_TAPS[name])
    doing = name
    t = 0
    run()
  }
  // The whole box walks, with the shadow and the place to tap in it.
  const box = host.parentElement ?? host
  const moveBox = (right, down) => { box.style.transform = right ? `translate(${right * 100}%, ${down * 100}%)` : '' }
  const endWalk = () => { walk?.remove(); walk = null; moveBox(0, 0); svg.style.visibility = ''; box.style.visibility = '' }

  const finish = () => {
    if (doing === 'walk') { endWalk(); start('hi'); return }
    const next = taps.afterwards()
    if (next) { start(next.move); playBlopSound(next.sound); return }
    doing = null
    // The poses only a tap needs, made ready while nothing is moving.
    if (!ready) { ready = true; prepare(new Set(Object.values(BLOP_TAPS).flatMap(({ plan }) => plan.map(([pose]) => pose)))) }
  }
  function tick(now) {
    frame = 0
    t += Math.min(LONGEST_STEP, (now - last) / 1000)
    const length = doing === 'walk' ? walk.length : figures[doing].length
    const at = Math.min(t, length)
    if (doing === 'walk') {
      walk.draw(at)
      const left = walk.leftToGo(at)
      moveBox(walk.from[0] * left, walk.from[1] * left)
    } else drawFigure(figures[doing], at)
    if (t >= length) finish()
    if (doing && doing !== 'turning') run()
  }

  return {
    /** It is in view: carries on from where it was paused, or greets again once it has finished. */
    play() {
      inView = true
      if (!doing) start('greeting')
      else if (doing !== 'turning') run()
    },
    pause() { inView = false; stop(); taps.forget(); hushBlop() },
    /** Someone tapped it. */
    tap() {
      if (doing === 'turning') return
      inView = true
      const { move: next, sound } = taps.tap(performance.now(), doing)
      if (next) start(next)
      if (sound) playBlopSound(sound)
    },
    /**
     * Its place has moved: it leaves, and walks in from the right.
     * @param {() => number[]} from  asked once the page is laid out: how far to
     *   the right and down it sets off, in widths of its box
     */
    async walkIn(from) {
      const walkNumber = ++walks
      stop()
      endWalk()
      taps.forget()
      doing = 'turning'
      box.style.visibility = 'hidden'
      const [part] = await Promise.all([
        Promise.race([import('./blopWalk.js').catch(() => null), wait(WALK_ARRIVES_WITHIN)]),
        wait(PAGE_TURNS),
      ])
      if (walkNumber !== walks) return
      if (!part) { endWalk(); start('hi'); return }
      const place = from()
      walk = { ...part.createWalk(host, colours, place[0] * PICTURE), from: place }
      moveBox(...place)
      svg.style.visibility = 'hidden'
      box.style.visibility = ''
      doing = 'walk'
      t = 0
      run()
    },
    isMuted,
    toggleMute() {
      if (toggleMute()) hushBlop()
      else playBlopSound('pop')
      return isMuted()
    },
    destroy() { walks += 1; inView = false; stop(); endWalk(); hushBlop(); svg.remove() },
  }
}
