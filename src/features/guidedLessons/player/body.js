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

/** A window on the body that moves to one part, with its name beside it. */
export function camera(seen = 0.8) {
  const box = document.createElement('div')
  box.className = 'gl-cam'
  box.innerHTML = `<div class="gl-cam-body">${IMG}</div><i class="gl-spot"></i><b class="gl-tag"></b>`
  const [body, spot, tag] = box.children
  box.style.paddingBottom = `${seen * 100}%` // the window's height, in its own widths
  const ZOOM = 1.15
  const tall = (H / W) * ZOOM
  return {
    box,
    /** @param {string} part  @param {string} [word]  the name to show, when it is not the part's own */
    go(part, word = PART_NAMES[part]) {
      const x = AT[part][0] / W
      const y = AT[part][1] / H
      const keep = (v, low) => Math.max(low, Math.min(0, v))
      const left = keep(0.5 - x * ZOOM, 1 - ZOOM)
      const top = keep(seen / 2 - y * tall, seen - tall)
      body.style.transform = `translate(${left * 100}%, ${(top / (H / W)) * 100}%) scale(${ZOOM})`
      const sx = left + x * ZOOM
      const sy = (top + y * tall) / seen
      spot.style.left = tag.style.left = `${sx * 100}%`
      spot.style.top = `${sy * 100}%`
      tag.style.top = `${sy * 100}%`
      tag.textContent = word
      // Where the whole name fits, even on a narrow phone: right of the ring, left of it, or over it.
      const room = (word.length * 9.5 + 66) / 328
      tag.className = `gl-tag ${1 - sx >= room ? '' : sx >= room ? 'is-left' : 'is-over'}`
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
  box.innerHTML = `${IMG}<svg viewBox="0 0 ${W} ${H}">${HIT.map(([part, shape], i) => `<g class="gl-hit" data-part="${part}" role="button" tabindex="0" aria-label="Place ${i + 1} on the body">${shape}</g>`).join('')}<g class="gl-marks"></g></svg><b class="gl-tag" hidden></b>`
  const marks = box.querySelector('.gl-marks')
  const tag = box.querySelector('.gl-tag')
  const press = (e) => { const hit = e.target.closest('.gl-hit'); if (hit) onPart(hit.dataset.part) }
  box.addEventListener('click', press)
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(e) } })
  return {
    box,
    mark(part, good) {
      marks.innerHTML = ring(part, good ? 'is-good' : 'is-not')
      tag.hidden = false
      tag.className = `gl-tag ${good ? 'is-good' : 'is-not'} ${LEFT.has(part) ? 'is-left' : ''}`
      tag.textContent = PART_NAMES[part]
      tag.style.left = `${(AT[part][0] / W) * 100}%`
      tag.style.top = `${(AT[part][1] / H) * 100}%`
    },
  }
}

// Which side of the picture each box stands on, and how far down (0 to 1).
const BOXES = { mouth: ['l', 0.2], small: ['l', 0.76], oesophagus: ['r', 0.3], stomach: ['r', 0.52], large: ['r', 0.74], anus: ['r', 0.94] }

/** The picture with an empty box for each part. onBox(part) is called when a box is tapped. */
export function labelBody(parts, onBox) {
  const box = document.createElement('div')
  box.className = 'gl-labels'
  // The whole drawing is 1000 units wide. The body stands in the middle of it.
  const wide = 470
  const left = (1000 - wide) / 2
  const k = wide / W
  const tall = H * k
  const line = (part) => {
    const [side, down] = BOXES[part]
    const y = down * tall
    const from = side === 'l' ? 245 : 755
    return `<path d="M${from} ${y}L${left + AT[part][0] * k} ${AT[part][1] * k}"/><circle cx="${left + AT[part][0] * k}" cy="${AT[part][1] * k}" r="7"/>`
  }
  box.innerHTML = `<div class="gl-labels-body">${IMG}</div><svg viewBox="0 0 1000 ${tall}" aria-hidden="true">${parts.map(line).join('')}</svg>${parts.map((part, i) => `<button type="button" class="gl-box is-${BOXES[part][0]}" data-part="${part}" style="top:${BOXES[part][1] * 100}%" aria-label="Box ${i + 1}, empty"></button>`).join('')}`
  box.addEventListener('click', (e) => { const b = e.target.closest('.gl-box'); if (b) onBox(b.dataset.part) })
  return { box, boxOf: (part) => box.querySelector(`.gl-box[data-part="${part}"]`) }
}
