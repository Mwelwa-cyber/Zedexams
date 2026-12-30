/**
 * The body picture from the Digestive System note, with its boxes and lines taken
 * away, and the places on it, in the picture's own units: 572 wide, 1060 tall.
 */
import { PART_NAMES } from './parts.js'

const W = 572
const H = 1060
const AT = {
  mouth: [204, 214], oesophagus: [276, 380], stomach: [348, 588], small: [262, 806], large: [393, 780], anus: [268, 1008],
  liver: [225, 560], gall: [192, 625], pancreas: [305, 672],
}
// Where a tap counts for each part. Later ones lie on top.
const HIT = [
  ['oesophagus', '<path d="M262 262C276 310 274 380 280 430S300 480 308 500" fill="none" stroke-width="120" stroke-linecap="butt"/>'],
  ['mouth', '<ellipse cx="205" cy="216" rx="78" ry="58"/>'],
  ['large', '<path d="M118 660H428V945H118Z"/><path d="M225 890H312V985H225Z"/>'],
  ['small', '<path d="M186 742H374V888H186Z"/>'],
  ['liver', '<path d="M140 565Q145 505 260 495L362 510Q355 540 300 565L255 585L235 602L160 660Q138 605 140 565Z"/>'],
  ['gall', '<ellipse cx="190" cy="628" rx="30" ry="22"/>'],
  ['pancreas', '<ellipse cx="312" cy="674" rx="80" ry="20"/>'],
  ['stomach', '<path d="M296 530L362 518Q402 545 400 592Q394 652 332 656L240 648L228 618Q296 618 306 574Z"/>'],
  ['anus', '<ellipse cx="268" cy="1016" rx="90" ry="32"/>'],
]
// Their names stand on the left, so they never cover the part being asked for.
const LEFT = new Set(['mouth', 'liver', 'gall', 'small'])

const IMG = '<img src="/images/guided-lessons/digestive-system.webp" alt="" width="572" height="1060" draggable="false">'
const ring = (part, extra = '') => `<g class="gl-ring ${extra}" transform="translate(${AT[part]})"><circle r="40"/><circle r="40" class="gl-pulse"/></g>`

const NARROW = 328 // a small phone, for a page that has not been laid out
const between = (v, low, high) => Math.max(low, Math.min(high, v))
/** How much bigger the rings, names and boxes are on a big picture. */
const bigger = (box, w, h) => {
  const by = between(Math.min(w / 540, h / 440), 1, 1.7)
  box.style.setProperty('--k', by.toFixed(2))
  return by
}
/** How wide a name is once it is written. */
const widthOf = (tag) => tag.offsetWidth || tag.textContent.length * 9.5 + 28

/**
 * A window on the body that moves to one part, with its name beside it.
 * `seen` is the height it likes, in its own widths. It always shows about the
 * same stretch of the body, however tall it is made (onScreen.js).
 */
export function camera(seen = 0.8) {
  const box = document.createElement('div')
  box.className = 'gl-cam'
  box.innerHTML = `<div class="gl-cam-body">${IMG}</div><i class="gl-spot"></i><b class="gl-tag"></b>`
  const [body, spot, tag] = box.children
  let at = [NARROW, NARROW * seen]
  let shown = null // the part
  const place = () => {
    if (!shown) return
    const [w, h] = at
    const s = bigger(box, w, h)
    const k = Math.min((w * 1.15) / W, h / 290) // pixels for one unit of the picture
    const keep = (v, size, room) => (size < room ? (room - size) / 2 : between(v, room - size, 0))
    const left = keep(w / 2 - AT[shown][0] * k, W * k, w)
    const top = keep(h / 2 - AT[shown][1] * k, H * k, h)
    body.style.transform = `translate(${left}px, ${top}px) scale(${(W * k) / w})`
    const x = left + AT[shown][0] * k
    const y = top + AT[shown][1] * k
    spot.style.left = `${x}px`
    spot.style.top = `${y}px`
    // Where the whole name fits: right of the ring, left of it, or over it.
    const wide = widthOf(tag)
    const by = 34 * s
    const right = x + by + wide <= w - 4
    const over = !right && x - by - wide < 4
    tag.style.left = `${right ? x + by : over ? between(x - wide / 2, 4, w - wide - 4) : x - by - wide}px`
    tag.style.top = `${between(!over ? y : y > 72 * s ? y - 52 * s : y + 52 * s, 20 * s, h - 20 * s)}px`
  }
  return {
    box,
    beside: true,
    least: 130,
    tall: (w) => w * seen,
    size(w, h) { if (w) at = [w, h]; place() },
    /** @param {string} part  @param {string} [word]  the name to show, when it is not the part's own */
    go(part, word = PART_NAMES[part]) {
      shown = part
      tag.textContent = word
      place()
      box.setAttribute('role', 'img')
      box.setAttribute('aria-label', word === '?' ? 'The body, with one part marked' : `The body, showing the ${word.toLowerCase()}`)
    },
  }
}

/** The whole body, to tap. onPart(part) is called with the part that was tapped. */
export function touchBody(onPart) {
  const box = document.createElement('div')
  box.className = 'gl-whole'
  // The names are left out of the labels, or they would give the answer away.
  box.innerHTML = `<div class="gl-whole-body">${IMG}<svg viewBox="0 0 ${W} ${H}">${HIT.map(([part, shape], i) => `<g class="gl-hit" data-part="${part}" role="button" tabindex="0" aria-label="Place ${i + 1} on the body">${shape}</g>`).join('')}<g class="gl-marks"></g></svg></div><b class="gl-tag" hidden></b>`
  const [body, tag] = box.children
  const marks = box.querySelector('.gl-marks')
  const press = (e) => { const hit = e.target.closest('.gl-hit'); if (hit) onPart(hit.dataset.part) }
  box.addEventListener('click', press)
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(e) } })
  let at = [NARROW, 357]
  let marked = null
  const place = () => {
    const [w, h] = at
    const k = Math.min((h - 16) / H, (w - 16) / W)
    const left = (w - W * k) / 2
    const top = (h - H * k) / 2
    Object.assign(body.style, { left: `${left}px`, top: `${top}px`, width: `${W * k}px`, height: `${H * k}px` })
    const by = 20 * bigger(box, w, h)
    if (!marked) return
    const x = left + AT[marked][0] * k
    const wide = widthOf(tag)
    tag.style.left = `${LEFT.has(marked) ? Math.max(4, x - by - wide) : Math.min(x + by, w - wide - 4)}px`
    tag.style.top = `${top + AT[marked][1] * k}px`
  }
  return {
    box,
    beside: true,
    least: 200,
    tall: () => 357, // 184 wide
    size(w, h) { if (w) at = [w, h]; place() },
    mark(part, good) {
      marked = part
      marks.innerHTML = ring(part, good ? 'is-good' : 'is-not')
      tag.hidden = false
      tag.className = `gl-tag ${good ? 'is-good' : 'is-not'}`
      tag.textContent = PART_NAMES[part]
      place()
    },
  }
}

// Which side of the picture each box stands on, and how far down (0 to 1).
const BOXES = { mouth: ['l', 0.2], small: ['l', 0.76], oesophagus: ['r', 0.3], stomach: ['r', 0.52], large: ['r', 0.74], anus: ['r', 0.94] }
const BOX_TALL = 44
const BOX_WIDE = 88 // beside the body, at the least: the longest word, Oesophagus, whole
const BOX_STEP = 47 // from one box to the next, at the least

/** The picture with an empty box for each part. onBox(part) is called when a box is tapped. */
export function labelBody(parts, onBox) {
  const box = document.createElement('div')
  box.className = 'gl-labels'
  box.innerHTML = `<div class="gl-labels-body">${IMG}</div><svg aria-hidden="true"></svg>${parts.map((part, i) => `<button type="button" class="gl-box" data-part="${part}" aria-label="Box ${i + 1}, empty"></button>`).join('')}`
  const [body, lines] = box.children
  const boxOf = (part) => box.querySelector(`.gl-box[data-part="${part}"]`)
  box.addEventListener('click', (e) => { const b = e.target.closest('.gl-box'); if (b) onBox(b.dataset.part) })

  /** The middles of the boxes on one side: level with their parts, never touching. */
  const middles = (side, h, s) => {
    const half = (BOX_TALL / 2) * s + 3
    const step = BOX_STEP * s
    // Four boxes need this height. In less, the lowest one goes to the side that has two.
    const sideOf = (p) => (p === 'anus' && h < 4 * step + 6 ? 'l' : BOXES[p][0])
    const list = parts.filter((p) => sideOf(p) === side).sort((a, b) => BOXES[a][1] - BOXES[b][1])
    const y = []
    list.forEach((p, i) => { y[i] = Math.max(BOXES[p][1] * h, i ? y[i - 1] + step : half) })
    for (let i = list.length - 1; i >= 0; i -= 1) y[i] = Math.min(y[i], i === list.length - 1 ? h - half : y[i + 1] - step)
    return list.map((p, i) => [p, y[i]])
  }
  return {
    box,
    boxOf,
    beside: true,
    least: 175,
    tall: (w) => w * 0.871, // the body in the middle, 47% of the width
    size(width, height) {
      const w = width || NARROW
      const h = height || NARROW * 0.871
      const k = Math.min(h / H, (w * 0.47) / W, (w - 2 * BOX_WIDE) / W)
      const left = (w - W * k) / 2
      const top = (h - H * k) / 2
      Object.assign(body.style, { left: `${left}px`, top: `${top}px`, width: `${W * k}px` })
      // The boxes take the room beside the body, up to a size that is still a label.
      const s = bigger(box, w, h)
      const wide = Math.min(left - 2, 150 * s)
      const from = Math.max(3, left - wide - w * 0.03)
      lines.setAttribute('viewBox', `0 0 ${w} ${h}`)
      lines.innerHTML = ['l', 'r'].flatMap((side) => middles(side, h, s).map(([part, y]) => {
        const b = boxOf(part)
        const x = side === 'l' ? from : w - from - wide
        Object.assign(b.style, { left: `${x}px`, top: `${y}px`, width: `${wide}px` })
        const px = left + AT[part][0] * k
        const py = top + AT[part][1] * k
        return `<path d="M${side === 'l' ? x + wide - 3 : x + 3} ${y}L${px} ${py}"/><circle cx="${px}" cy="${py}" r="2.6"/>`
      })).join('')
    },
  }
}
