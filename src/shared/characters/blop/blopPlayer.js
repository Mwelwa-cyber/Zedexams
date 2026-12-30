/**
 * Draws a moving Blop into an element. Loaded on its own, after the page
 * (see BlopFriend.jsx), together with the drawings.
 */
import { FigureMove } from '../drawnFigureCore.js'
import { addFigure, drawingsFrom, drawnSvg, prepare } from '../drawnFigureParts.js'
import { isMuted, toggleMute } from '../../../utils/soundEffects.js'
import { addBag, addStrap } from './blopBag.js'
import { BLOP_LOOKS, BLOP_TAPS, bagAt } from './blopMovesCore.js'
import { hushBlop, playBlopSound } from './blopSounds.js'
import { createTaps } from './blopTapsCore.js'
import drawingsUrl from './blopDrawings.json?url'

// After a pause (another tab, a busy phone) carry on, rather than jump ahead.
const LONGEST_STEP = 1 / 15
// The picture is this wide: a walk is planned in the same units.
const PICTURE = 940
// A turned tablet needs a moment to lay the page out again. If the walk has
// still not arrived after the second time, Blop just stands in its new place.
const PAGE_TURNS = 450
const WALK_ARRIVES_WITHIN = 2500

const loadDrawings = drawingsFrom(drawingsUrl)
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
let made = 0

/**
 * @param {HTMLElement} host      in Blop's own box (BlopFriend.jsx); emptied by destroy()
 * @param {'photo'|'page'} look
 * @param {() => object|null} voice  how its face is while it speaks (guidedLessons/player/talk.js)
 */
export async function createBlop(host, look, voice = () => null) {
  const { move, colours } = BLOP_LOOKS[look]
  const drawings = await loadDrawings()
  const figures = { greeting: new FigureMove(drawings, move) }
  await prepare(drawings, figures.greeting.poses)

  const id = `blop-${++made}`
  const svg = drawnSvg()
  const paint = addFigure(svg, colours, id)
  const straps = addStrap(svg, `${id}-ink`)
  const bag = addBag(svg)
  const drawFigure = (figure, t) => {
    const said = voice()
    paint(figure.shapes(figure.pose(t, said)))
    const hang = bagAt(figure, t)
    for (const strap of straps) strap.setAttribute('d', hang.strap)
    bag.setAttribute('transform', hang.bag)
    return Boolean(said)
  }
  drawFigure(figures.greeting, 0)
  host.appendChild(svg)

  const taps = createTaps()
  // 'greeting', one of BLOP_TAPS, 'walk', 'turning' while a walk is fetched, or null at rest.
  let doing = 'greeting'
  let rests = 'greeting' // the move whose last picture it stands in
  let talks = false
  let drawn = 0
  let t = 0
  let frame = 0
  let last = null // when the frame before this one began, or null when a move sets off
  let inView = false
  let walk = null
  let walks = 0
  let ready = false
  let here = null // told when a walk has arrived
  let asked = null // a move asked for while another was going on

  const run = () => { if (!frame && inView) frame = requestAnimationFrame(tick) }
  const stop = () => { cancelAnimationFrame(frame); frame = 0; last = null }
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
    if (doing === 'walk') { endWalk(); start('hi'); here?.(); return }
    const next = taps.afterwards()
    if (next) { start(next.move); playBlopSound(next.sound); return }
    if (asked) { const name = asked; asked = null; start(name); return }
    rests = doing
    doing = null
    // The poses only a tap needs, made ready while nothing is moving.
    if (!ready) { ready = true; prepare(drawings, new Set(Object.values(BLOP_TAPS).flatMap(({ plan }) => plan.map(([pose]) => pose)))) }
  }
  function tick(now) {
    frame = 0
    // From the start of one frame to the start of the next, so that a phone that
    // is slow to draw loses pictures, never time.
    t += last === null ? 0 : Math.min(LONGEST_STEP, (now - last) / 1000)
    last = now
    if (!doing) {
      // It stands and speaks: 30 pictures a second is enough for that.
      if (now - drawn > 30) { drawn = now; talks = drawFigure(figures[rests], figures[rests].length) }
      if (talks) run()
      else last = null
      return
    }
    const length = doing === 'walk' ? walk.length : figures[doing].length
    const at = Math.min(t, length)
    if (doing === 'walk') {
      walk.draw(at)
      const left = walk.leftToGo(at)
      moveBox(walk.from[0] * left, walk.from[1] * left)
    } else talks = drawFigure(figures[doing], at)
    if (t >= length) finish()
    if (doing ? doing !== 'turning' : talks) run()
    else last = null
  }

  return {
    /** It has begun to speak. */
    talk() { talks = true; inView = true; if (doing !== 'turning') run() },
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
      else run()
      if (sound) playBlopSound(sound)
    },
    /** One of its moves, without a sound. A move that has begun is finished first. */
    act(name) { inView = true; if (doing) { asked = name; if (doing !== 'turning') run() } else start(name) },
    /**
     * Its place has moved: it leaves, and walks in from the right.
     * @param {() => number[]} from  asked once the page is laid out: how far to
     *   the right and down it sets off, in widths of its box
     * @param {() => void} [arrived]  told once it stands in its place
     */
    async walkIn(from, arrived) {
      here = arrived
      if (arrived) inView = true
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
      if (!part) { endWalk(); start('hi'); here?.(); return }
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
