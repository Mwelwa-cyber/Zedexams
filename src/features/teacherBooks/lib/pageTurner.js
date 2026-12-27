/**
 * Turning the pages of a book: a sheet folds over like paper and follows the
 * finger. Framework-free, because it moves the same few elements sixty times a
 * second; the sheets themselves are drawn by React (components/BookReader.jsx).
 *
 * The owner's words for it: "It shouldn't be too hard to flip a book",
 * "Sometimes it is getting stuck". So:
 *   • a short, light slide is enough (LIGHT px), slanted and quick ones too;
 *   • EVERY turn ends by itself. A finger lost by the phone, a call coming in,
 *     a skipped animation: the sheet still falls to one side or the other.
 *
 * React owns every className here except those in MINE, which it never writes.
 */
import { faceOf, sizeOf } from './bookCore.js'

export const LIGHT = 20
const MINE = { on: 'is-on', top: 'is-top', under: 'is-under', zoomed: 'is-zoomed', quiet: 'is-quiet' }

/**
 * @param {object} o
 * @param {HTMLElement} o.screen the whole reading screen (listens for the finger)
 * @param {HTMLElement} o.strip  holds one child per sheet, and one last child: the end or the lock
 * @param {boolean} o.calm       the device asks for no motion
 * @param {boolean} o.touch      the device is worked with a finger
 * @param {(at: number, page: number|null) => void} o.onRest a sheet has come to rest
 * @param {(words: string) => void} o.onSay  a short line for the reader
 * @param {() => boolean} o.isBusy the bars must stay (a hint or the contents is open)
 */
export function createPageTurner({ screen, strip, calm, touch, onRest, onSay, isBusy }) {
  let book = null
  let box = { W: 0, H: 0, mode: 'one' }
  let sheets = []
  let isFront = false // the cover has nothing before it, so nothing is said there
  let at = -1
  let page = 1
  let zoom = 1
  let turning = null
  let slide = null
  let pinch = null
  let drag = null
  let pinchedAt = 0
  let tapTimer = 0
  let quietTimer = 0
  let wheelAt = 0

  const sheetAt = (i) => strip.children[i]
  const facesIn = (el) => el.querySelectorAll('[data-page], [data-like]')

  // ── Sizes ──
  function fit(el, z) {
    if (el.dataset.like) {
      const { vis, h } = sizeOf(Number(el.dataset.like), box, book)
      el.style.width = `${vis * z}px`
      el.style.height = `${h * z}px`
      return
    }
    const f = faceOf(Number(el.dataset.page), box, book, z)
    el.style.width = `${f.width}px`
    el.style.height = `${f.height}px`
    const [body, foot] = el.querySelectorAll('i')
    const size = `${f.picture[0]}px ${f.picture[1]}px`
    Object.assign(body.style, { top: `${f.body.top}px`, height: `${f.body.height}px`, backgroundSize: size, backgroundPosition: `${f.left}px 0px` })
    Object.assign(foot.style, { bottom: '0px', height: `${f.foot.height}px`, backgroundSize: size, backgroundPosition: `${f.left}px ${f.foot.from}px` })
  }

  // ── The bars slip away while reading ──
  const onBars = () => !touch && [...screen.querySelectorAll('[data-bar]')].some((b) => b.matches(':hover'))
  const quiet = () => { if (!isBusy() && sheets[at]) screen.classList.add(MINE.quiet) }
  function wake(ms) {
    screen.classList.remove(MINE.quiet)
    clearTimeout(quietTimer)
    if (ms) quietTimer = setTimeout(() => { if (onBars()) wake(2500); else quiet() }, ms)
  }

  // ── The turning sheet ──
  // The sheet on top is cut at the fold; the part past the fold lies over it as
  // a flap, showing the back of the paper: the next page on a computer, plain
  // paper on a phone. `d` is how far its edge has come.
  function lift(dir) {
    if (zoom !== 1) setZoom(1)
    const i = dir > 0 ? at : at - 1
    const top = sheetAt(i)
    const under = sheetAt(i + 1)
    const { vis: pw, h } = sizeOf(sheets[i][0], box, book)
    const two = box.mode === 'two'
    const edge = (box.W + pw * (two ? 2 : 1)) / 2
    const last = i + 1 === sheets.length
    const flap = document.createElement('div')
    const shade = document.createElement('div')
    flap.className = 'tbk-flap'
    shade.className = 'tbk-fold'
    for (const el of [flap, shade]) {
      el.setAttribute('aria-hidden', 'true')
      el.style.height = `${Math.min(h, box.H)}px`
      el.style.top = `${Math.max(0, (box.H - h) / 2)}px`
    }
    flap.style.width = `${pw}px`
    const face = two ? (last ? null : under.querySelector('[data-page]')) : top.querySelector('[data-page]')
    if (face) {
      const copy = face.cloneNode(true)
      copy.removeAttribute('data-page')
      copy.style.position = 'absolute'
      copy.style.left = '0'
      copy.style.top = `${two ? 0 : -top.scrollTop}px`
      if (!two) copy.classList.add('tbk-back-of-sheet')
      flap.append(copy)
    }
    flap.append(document.createElement('b'))
    screen.append(shade, flap)
    under.scrollTop = 0
    top.classList.add(MINE.top)
    under.classList.add(MINE.under)
    turning = {
      dir, top, under, flap, shade, pw, edge, end: 2 * pw, frame: 0, goal: null,
      soft: two ? last : edge - pw > 2, // the flap would hang over the empty side, so it fades there
      d: dir > 0 ? 0 : 2 * pw,
    }
    bend(turning.d)
    quiet()
  }

  function bend(to) {
    const t = turning
    const d = Math.min(t.end, Math.max(0, to))
    const fold = t.edge - d / 2
    const k = d / t.end
    t.d = d
    t.top.style.clipPath = `inset(0 ${box.W - fold}px 0 0)`
    t.flap.style.transform = `translateX(${t.edge - d}px)`
    t.flap.style.clipPath = `inset(0 ${t.pw - d / 2}px 0 -30px)`
    t.flap.style.setProperty('--w', `${d / 2}px`)
    t.shade.style.transform = `translateX(${fold}px)`
    t.shade.style.opacity = Math.min(1, k * 8, (1 - k) * 4)
    const seen = t.soft ? Math.min(1, (1 - k) * 4) : 1
    t.flap.style.opacity = seen
    if (box.mode === 'two' && t.soft) t.top.style.opacity = seen
  }

  function drop() {
    const t = turning
    turning = null
    cancelAnimationFrame(t.frame)
    clearTimeout(t.guard)
    t.flap.remove()
    t.shade.remove()
    t.top.style.clipPath = ''
    t.top.style.opacity = ''
    t.top.classList.remove(MINE.top)
    t.under.classList.remove(MINE.under)
  }

  /** Let the sheet fall: over to the next one, or back to where it was. */
  function fall(over, toPage, gentle) {
    const t = turning
    if (!t || t.goal) return
    const from = t.d
    const to = (t.dir > 0) === over ? t.end : 0
    const ms = Math.max(140, (gentle ? 420 : 340) * Math.abs(to - from) / t.end)
    t.goal = [over ? at + t.dir : at, over ? toPage : page]
    let began = 0
    const tick = (now) => {
      if (turning !== t) return
      began = began || now
      const k = Math.min(1, (now - began) / ms)
      const e = gentle ? (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2) : 1 - (1 - k) ** 2
      bend(from + (to - from) * e)
      if (k < 1) t.frame = requestAnimationFrame(tick)
      else stop()
    }
    t.frame = requestAnimationFrame(tick)
    t.guard = setTimeout(() => { if (turning === t) stop() }, ms + 250) // even if the phone skips the animation
  }

  function turnTo(dir, toPage) { stop(); lift(dir); fall(true, toPage, true) }

  /** End any turn now, where it was going. */
  function stop() {
    if (!turning) return
    const goal = turning.goal || [at, page]
    drop()
    rest(...goal)
  }

  const canTurn = (dir) => sheets.length > 0 && at + dir >= 0 && at + dir <= sheets.length
  const atStart = () => { if (sheets.length && !isFront) onSay('This is the first page of the unit') }

  /** A sheet has come to rest. */
  function rest(i, toPage) {
    if (i !== at) {
      if (zoom !== 1) setZoom(1)
      if (sheetAt(i)) sheetAt(i).scrollTop = 0
    }
    at = i
    ;[...strip.children].forEach((el, k) => el.classList.toggle(MINE.on, k === i))
    const sheet = sheets[i]
    if (sheet) page = sheet.includes(toPage) ? toPage : sheet[0]
    else wake()
    onRest(i, sheet ? page : null)
  }

  function jumpTo(toPage, smooth) {
    const i = Math.max(0, sheets.findIndex((s) => s.includes(toPage)))
    if (smooth && !calm && Math.abs(i - at) === 1) turnTo(i - at, toPage)
    else { stop(); rest(i, toPage) }
  }

  function step(dir) {
    stop()
    if (at + dir < 0) { atStart(); return }
    if (!canTurn(dir)) return
    if (calm) rest(at + dir)
    else turnTo(dir)
  }

  // ── Zoom: buttons, two fingers, two taps ──
  function setZoom(to, fx = box.W / 2, fy = box.H / 2) {
    const sheet = sheetAt(at)
    if (!sheet || !sheets[at]) return
    const z = Math.min(4, Math.max(1, to))
    const pair = sheet.firstElementChild
    const k = z / zoom
    const x = sheet.scrollLeft + fx - pair.offsetLeft + sheet.offsetLeft
    const y = sheet.scrollTop + fy - pair.offsetTop + sheet.offsetTop
    zoom = z
    for (const el of facesIn(sheet)) fit(el, z)
    sheet.classList.toggle(MINE.zoomed, z > 1)
    sheet.scrollLeft = x * k - fx + pair.offsetLeft - sheet.offsetLeft
    sheet.scrollTop = y * k - fy + pair.offsetTop - sheet.offsetTop
  }
  function zoomBy(k) {
    wake(6000)
    const z = zoom * k
    setZoom(k < 1 && z < 1.05 ? 1 : z)
  }

  // ── One finger, or the mouse, slides the sheet over ──
  function slideStart(x, y) {
    if (turning && !turning.goal) fall(false) // a sheet left in the air by a lost finger comes down
    slide = { x, y, at: [[x, performance.now()]], on: false }
  }
  /** Which way a slide turns the sheet; 0 when it is not a sideways slide. */
  function sideways(dx, dy) {
    // Where nothing scrolls up and down, a slanted slide counts too.
    const flat = sheets[at] && zoom === 1 && box.mode !== 'scroll'
    return Math.abs(dx) > Math.abs(dy) * (flat ? 0.45 : 1) ? (dx < 0 ? 1 : -1) : 0
  }
  function slideMove(x, y) {
    const s = slide
    const dx = x - s.x
    const dy = y - s.y
    if (!s.on) {
      if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return false
      const dir = sideways(dx, dy)
      if (!dir) {
        // On a page that cannot scroll, wait and see.
        if (!sheets[at] || zoom > 1 || box.mode === 'scroll') slide = null
        return false
      }
      // Zoomed in, a slide moves about the page until its edge is reached.
      const el = sheetAt(at)
      if (zoom > 1 && (dir > 0 ? el.scrollLeft < el.scrollWidth - el.clientWidth - 2 : el.scrollLeft > 2)) { slide = null; return false }
      stop()
      if (!canTurn(dir)) { if (dir < 0) atStart(); slide = null; return true }
      s.on = true
      s.dir = dir
      lift(dir)
    }
    if (!turning || turning.goal) { slide = null; return false }
    s.at.push([x, performance.now()])
    if (s.at.length > 6) s.at.shift()
    const gone = Math.max(0, (s.x - x) * s.dir) * 2
    bend(s.dir > 0 ? gone : turning.end - gone)
    return true
  }
  function slideEnd(x, y) {
    const s = slide
    slide = null
    if (!s) { fall(false); return }
    if (!s.on) { // a flick so quick that no move was seen
      const dir = x === undefined ? 0 : sideways(x - s.x, y - s.y)
      if (!dir || Math.abs(x - s.x) < LIGHT || zoom > 1) return
      pinchedAt = Date.now()
      stop()
      if (canTurn(dir)) turnTo(dir)
      return
    }
    if (!turning || turning.goal) return
    const last = s.at[s.at.length - 1]
    const endX = x === undefined ? last[0] : x
    const now = performance.now()
    const old = s.at.find((p) => now - p[1] < 90) || last
    const back = (endX - old[0]) * s.dir / Math.max(8, now - old[1])
    fall((s.x - endX) * s.dir >= LIGHT && back < 0.25)
  }

  // ── Listening ──
  const undo = []
  const listen = (target, name, fn, options) => {
    target.addEventListener(name, fn, options)
    undo.push(() => target.removeEventListener(name, fn, options))
  }
  const aside = (e) => e.target.closest('input, [data-aside]')
  const apart = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)

  function touchMove(e) {
    const t = e.touches
    if (pinch && t.length === 2) {
      if (e.cancelable) e.preventDefault()
      stop()
      setZoom(pinch.z * apart(t) / pinch.d, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2)
    } else if (slide && t.length === 1 && slideMove(t[0].clientX, t[0].clientY) && e.cancelable) e.preventDefault()
  }
  function touchEnd(e) {
    if (pinch && e.touches.length < 2) { pinch = null; pinchedAt = Date.now(); if (zoom < 1.15) setZoom(1) }
    const c = e.type === 'touchend' && e.changedTouches && e.changedTouches[0]
    if (c) slideEnd(c.clientX, c.clientY)
    else slideEnd()
  }
  // On the whole screen, so a slide that starts on a bar turns the page too.
  listen(screen, 'touchstart', (e) => {
    if (aside(e)) return
    const t = e.touches
    const on = e.target
    // If what was touched leaves the page (a picture takes the place of
    // "loading"), its events no longer reach the screen, so they are taken from
    // it directly. This is one way a page used to get stuck.
    const lost = (fn) => (ev) => { if (!on.isConnected) fn(ev) }
    const move = lost(touchMove)
    const up = (ev) => {
      on.removeEventListener('touchmove', move)
      on.removeEventListener('touchend', up)
      on.removeEventListener('touchcancel', up)
      lost(touchEnd)(ev)
    }
    on.addEventListener('touchmove', move, { passive: false })
    on.addEventListener('touchend', up)
    on.addEventListener('touchcancel', up)
    if (t.length === 2) {
      stop()
      slide = null
      if (sheets[at]) { pinch = { d: apart(t), z: zoom }; if (e.cancelable) e.preventDefault() }
    } else if (t.length === 1) { pinch = null; slideStart(t[0].clientX, t[0].clientY) }
  }, { passive: false })
  listen(screen, 'touchmove', touchMove, { passive: false })
  listen(screen, 'touchend', touchEnd)
  listen(screen, 'touchcancel', touchEnd)
  const letGo = () => { pinch = null; drag = null; if (slide || turning) slideEnd() }
  listen(window, 'blur', letGo)
  listen(document, 'visibilitychange', letGo)

  listen(strip, 'pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('button')) return
    const el = sheetAt(at)
    drag = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, el, far: 0 }
    if (zoom === 1) slideStart(e.clientX, e.clientY)
  })
  listen(window, 'pointermove', (e) => {
    if (!drag || e.pointerType !== 'mouse') return
    if (!e.buttons) { drag = null; slideEnd(e.clientX, e.clientY); return } // let go outside the window
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    drag.far = Math.max(drag.far, Math.hypot(dx, dy))
    if (zoom > 1) { drag.el.scrollLeft = drag.left - dx; drag.el.scrollTop = drag.top - dy } else if (slide) slideMove(e.clientX, e.clientY)
  })
  listen(window, 'pointerup', (e) => {
    if (!drag || e.pointerType !== 'mouse') return
    if (drag.far > 6) pinchedAt = Date.now()
    drag = null
    slideEnd(e.clientX, e.clientY)
  })
  listen(screen, 'pointermove', (e) => { if (e.pointerType === 'mouse' && !drag) wake(2500) })

  // Two fingers sideways on a laptop's touch pad.
  listen(strip, 'wheel', (e) => {
    if (zoom > 1 || Math.abs(e.deltaX) < 12 || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
    e.preventDefault()
    const fresh = Date.now() - wheelAt > 250
    wheelAt = Date.now()
    if (fresh) step(e.deltaX > 0 ? 1 : -1)
  }, { passive: false })

  listen(strip, 'click', (e) => {
    if (e.target.closest('button, a') || !sheets[at] || Date.now() - pinchedAt < 350) return
    const x = e.clientX / box.W
    const ring = document.createElement('span')
    ring.className = 'tbk-ring'
    ring.setAttribute('aria-hidden', 'true')
    ring.style.left = `${e.clientX}px`
    ring.style.top = `${e.clientY}px`
    screen.append(ring)
    setTimeout(() => ring.remove(), 460)
    if (zoom === 1 && box.mode !== 'scroll' && x < 0.22) { step(-1); return }
    if (zoom === 1 && box.mode !== 'scroll' && x > 0.78) { step(1); return }
    if (tapTimer) { clearTimeout(tapTimer); tapTimer = 0; setZoom(zoom > 1 ? 1 : 2, e.clientX, e.clientY); return }
    tapTimer = setTimeout(() => { tapTimer = 0; if (screen.classList.contains(MINE.quiet)) wake(); else quiet() }, 240)
  })

  return {
    /** New sheets are on the screen: size them, and open at this page. */
    show(next) {
      if (turning) drop()
      slide = null
      ;({ book, box, sheets, isFront } = next)
      zoom = 1
      at = -1
      for (const el of facesIn(strip)) fit(el, 1)
      rest(Math.max(0, sheets.findIndex((s) => s.includes(next.page))), next.page)
    },
    jumpTo,
    step,
    zoomBy,
    wake,
    quiet,
    destroy() {
      if (turning) drop()
      clearTimeout(tapTimer)
      clearTimeout(quietTimer)
      for (const off of undo) off()
    },
  }
}
