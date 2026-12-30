/**
 * One small screen for each kind of step (lib/content/). Each gets the step, the
 * place to draw in, and `on`:
 *   on.say(who, act, words, aloud)  the friend speaks; aloud when it says more than the bubble holds
 *   on.left(n, of, idle, check)     how many are left to press. idle() when the child stops for a
 *                                   while; check() by itself once none is left
 *   on.auto(what, ms, words)        goes on by itself: once the friend has finished, and then ms later
 *   on.next()                       the next step
 *   on.picture(p)                   the step's picture, which gets the height that is left (onScreen.js)
 *   on.right(), on.wrong(seen, only)  the answer. on.wrong() returns true when a second try is left;
 *                                   only: the parts of the picture that were wrong
 */
import { camera, labelBody, touchBody } from './body.js'
import { PART_NAMES } from './parts.js'
import { playCue } from '../../../utils/soundEffects.js'

export const bold = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild }
const question = (q) => make(`<h1 class="gl-q" tabindex="-1">${bold(q)}</h1>`)
const TICK = '<svg class="gl-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'

/** Buttons with one right answer. The one that was wrong steps back, so a second try is easier. */
function choices(step, at, on, { side = '', after } = {}) {
  const list = make(`<div class="gl-choices ${side}">${step.options.map((o, i) => `<button type="button" class="gl-choice" data-i="${i}"><span>${bold(o.text)}</span></button>`).join('')}</div>`)
  let over = false
  const finish = () => {
    over = true
    for (const b of list.children) {
      const good = step.options[b.dataset.i].right
      b.disabled = true
      b.classList.toggle('is-good', good)
      if (good) b.insertAdjacentHTML('beforeend', TICK)
    }
    after?.()
  }
  list.addEventListener('click', (e) => {
    const b = e.target.closest('.gl-choice')
    if (!b || over || b.disabled) return
    if (step.options[b.dataset.i].right) { finish(); on.right() } else {
      b.disabled = true
      b.classList.add('is-not')
      if (!on.wrong()) finish()
    }
  })
  at.append(list)
}

const KINDS = {
  tell(step, at, on) {
    on.say('puff', step.act, step.say)
    at.append(make(`<ol class="gl-plan">${step.plan.map((p) => `<li>${bold(p)}</li>`).join('')}</ol>`))
    on.auto(on.next, 1600, step.go) // time to read the plan
  },

  guess(step, at, on) {
    on.say('puff', step.act, step.say, `${step.say} ${step.q}`)
    at.append(question(step.q))
    const list = make(`<div class="gl-choices">${step.options.map((o, i) => `<button type="button" class="gl-choice" data-i="${i}"><span>${o.text}</span></button>`).join('')}</div>`)
    list.addEventListener('click', (e) => {
      const b = e.target.closest('.gl-choice')
      if (!b || b.disabled) return
      playCue('tap')
      for (const other of list.children) other.disabled = true
      b.classList.add('is-mine')
      on.say('puff', 'key', step.options[b.dataset.i].reply)
      on.auto(on.next)
    })
    at.append(list)
  },

  /**
   * The child presses each verb and Puff acts it out on the big stage, with the word under it.
   * Nothing goes on until every word has been pressed and the last one has been acted out.
   */
  act(step, at, on) {
    const word = make('<p class="gl-verb-now" aria-live="polite"></p>')
    const row = make(`<div class="gl-verbs">${step.words.map((w) => `<button type="button">${w}${TICK}</button>`).join('')}</div>`)
    const all = [...row.children]
    const seen = new Set()
    const left = () => all.filter((b) => !seen.has(b))
    const point = () => {
      const b = left()[0]
      const n = all.indexOf(b)
      all.forEach((other) => { other.classList.toggle('is-pointed', other === b); other.removeAttribute('aria-current') })
      word.textContent = ''
      const side = n < 3 ? n / 2 : n - 3
      on.say('puff', `stage:${side < 0.4 ? 'pointLeft' : side > 0.6 ? 'pointRight' : 'pointDown'}`, step.keep, 'Try this one!')
    }
    row.addEventListener('click', (e) => {
      const b = e.target.closest('button')
      if (!b) return
      const w = b.textContent
      seen.add(b)
      b.classList.add('is-seen')
      all.forEach((other) => { other.classList.remove('is-pointed'); if (other === b) other.setAttribute('aria-current', 'true'); else other.removeAttribute('aria-current') })
      word.textContent = w
      word.classList.remove('is-new')
      void word.offsetWidth
      word.classList.add('is-new')
      playCue('tap')
      on.say('puff', `stage:${w}`, step.keep, `${w[0].toUpperCase()}${w.slice(1)}!`)
      if (left().length) on.left(left().length, all.length, point)
      else on.auto(on.next, 2000) // the last one is acted out to its end
    })
    at.append(word, row)
    on.say('puff', `stage:${step.act}`, step.say)
    on.left(all.length, all.length, point)
  },

  show(step, at, on) {
    on.say('puff', step.act, step.say, `${step.say} ${step.words.join(' ')} ${step.ask}`)
    const line = make(`<p class="gl-sentence">${step.words.map((w, i) => `<span class="${i === step.verb ? 'gl-the-verb' : ''}">${w}</span>`).join(' ')}</p>`)
    at.append(line, make(`<p class="gl-ask">${step.ask}</p>`))
    const reveal = () => {
      playCue('tap')
      line.classList.add('is-shown')
      on.say('puff', 'key', step.answer)
      on.auto(on.next)
    }
    on.auto(reveal, 500, 'Show me')
  },

  tour(step, at, on) {
    const cam = camera()
    at.append(cam.box)
    on.picture(cam)
    let i = -1
    const go = () => {
      i += 1
      if (i === step.stops.length) { on.next(); return }
      const { part, say } = step.stops[i]
      cam.go(part)
      if (i) playCue('tap')
      on.say('puff', step.act, say)
      on.auto(go)
    }
    go()
  },

  pick(step, at, on) {
    at.append(question(step.q))
    choices(step, at, on)
  },

  part(step, at, on) {
    const cam = camera(0.6)
    cam.go(step.part, '?')
    at.append(question(step.q), cam.box)
    on.picture(cam)
    choices(step, at, on, { after: () => cam.go(step.part) })
  },

  gap(step, at, on) {
    const line = make(`<p class="gl-sentence">${step.line[0]} <span class="gl-hole">&nbsp;</span> ${step.line[1]}</p>`)
    at.append(question(step.q), line)
    choices(step, at, on, { side: 'is-row', after: () => { const h = line.querySelector('.gl-hole'); h.textContent = step.options.find((o) => o.right).text; h.classList.add('is-full') } })
  },

  word(step, at, on) {
    at.append(question(step.q))
    const line = make(`<div class="gl-sentence is-taps">${step.words.map((w, i) => `<button type="button" data-i="${i}">${w}</button>`).join(' ')}</div>`)
    const finish = () => { for (const b of line.children) { b.disabled = true; b.classList.toggle('is-good', Number(b.dataset.i) === step.right) } }
    line.addEventListener('click', (e) => {
      const b = e.target.closest('button')
      if (!b || b.disabled) return
      if (Number(b.dataset.i) === step.right) { finish(); on.right() } else {
        b.disabled = true
        b.classList.add('is-not')
        if (!on.wrong()) finish()
      }
    })
    at.append(line)
  },

  all(step, at, on) {
    at.append(question(step.q))
    const list = make(`<div class="gl-tiles">${step.options.map((o, i) => `<button type="button" class="gl-tile" aria-pressed="false" data-i="${i}">${o.text}</button>`).join('')}</div>`)
    const tiles = [...list.children]
    const isRight = (b) => step.options[b.dataset.i].right
    const picked = () => tiles.filter((b) => b.getAttribute('aria-pressed') === 'true')
    const need = step.options.filter((o) => o.right).length
    const finish = () => tiles.forEach((b) => { b.disabled = true; b.setAttribute('aria-pressed', 'false'); b.classList.toggle('is-good', isRight(b)); b.classList.toggle('is-not', !isRight(b)) })
    const check = () => {
      const mine = picked()
      if (mine.length === need && mine.every(isRight)) { finish(); on.right(); return }
      if (!on.wrong()) { finish(); return }
      // What is right stays picked.
      for (const b of mine) if (!isRight(b)) { b.setAttribute('aria-pressed', 'false'); b.disabled = true; b.classList.add('is-not') }
      ready()
    }
    const ready = () => on.left(need - picked().length, need, null, check)
    list.addEventListener('click', (e) => {
      const b = e.target.closest('.gl-tile')
      if (!b || b.disabled) return
      const on1 = b.getAttribute('aria-pressed') === 'true'
      if (!on1 && picked().length === need) return
      b.setAttribute('aria-pressed', String(!on1))
      playCue('tap')
      ready()
    })
    at.append(list)
    ready()
  },

  order(step, at, on) {
    at.append(question(step.q))
    const answer = make('<div class="gl-answer" role="group" aria-label="Your sentence"></div>')
    const bank = make(`<div class="gl-tiles is-bank">${step.tiles.map((t, i) => `<button type="button" class="gl-tile" data-i="${i}">${t}</button>`).join('')}</div>`)
    let mine = []
    let over = false
    const draw = () => {
      answer.innerHTML = step.right.map((_, n) => (mine[n] === undefined
        ? `<span class="gl-slot" data-n="${n}">&nbsp;</span>`
        : `<button type="button" class="gl-tile is-put" data-n="${n}">${step.tiles[mine[n]]}</button>`)).join('') + (step.end ? `<span class="gl-stop">${step.end}</span>` : '')
      for (const b of bank.children) b.disabled = mine.includes(Number(b.dataset.i))
      if (!over) on.left(step.right.length - mine.length, step.right.length, null, check)
    }
    const words = () => mine.map((i) => step.tiles[i])
    const finish = () => {
      over = true
      mine = step.right.map((w) => step.tiles.indexOf(w))
      draw()
      for (const b of answer.querySelectorAll('.gl-tile')) { b.disabled = true; b.classList.add('is-good') }
      bank.hidden = true
    }
    const check = () => {
      if (words().every((w, i) => w === step.right[i])) { finish(); on.right(); return }
      if (!on.wrong()) { finish(); return }
      // What is right from the start stays. The rest goes back.
      let good = 0
      while (step.tiles[mine[good]] === step.right[good]) good += 1
      mine = mine.slice(0, good)
      draw()
    }
    // A word can be dragged too: from the bank into a place, from one place to another, or back out.
    let drag = null
    let skip = false
    const grab = (e) => {
      const b = e.target.closest('.gl-tile')
      if (over || !b || b.disabled || e.button > 0) return
      const from = b.dataset.n === undefined ? null : Number(b.dataset.n)
      drag = { b, from, i: from === null ? Number(b.dataset.i) : mine[from], x: e.clientX, y: e.clientY, ghost: null }
      b.setPointerCapture?.(e.pointerId)
    }
    const move = (e) => {
      if (!drag) return
      if (!drag.ghost) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return
        const r = drag.b.getBoundingClientRect()
        drag.dx = drag.x - r.left
        drag.dy = drag.y - r.top
        drag.ghost = drag.b.cloneNode(true)
        drag.ghost.classList.add('is-ghost')
        drag.ghost.style.width = `${r.width}px`
        drag.b.classList.add('is-lifted')
        at.append(drag.ghost)
      }
      drag.ghost.style.left = `${e.clientX - drag.dx}px`
      drag.ghost.style.top = `${e.clientY - drag.dy}px`
    }
    const drop = (e) => {
      const d = drag
      drag = null
      if (!d?.ghost) return
      d.ghost.remove()
      d.b.classList.remove('is-lifted')
      skip = true
      setTimeout(() => { skip = false }, 60) // the tap a phone may send after a drag
      if (e.type === 'pointercancel') return
      const under = document.elementFromPoint(e.clientX, e.clientY)
      const into = under?.closest('.gl-answer') === answer
      if (d.from !== null) mine.splice(d.from, 1)
      if (into) {
        const spot = under.closest('[data-n]')
        const n = spot ? Math.min(Number(spot.dataset.n), mine.length) : mine.length
        if (mine.length >= step.right.length) mine.splice(Math.min(n, mine.length - 1), 1, d.i)
        else mine.splice(n, 0, d.i)
      } else if (d.from === null) return
      playCue('tap')
      draw()
    }
    for (const box of [answer, bank]) {
      box.addEventListener('pointerdown', grab)
      box.addEventListener('pointermove', move)
      box.addEventListener('pointerup', drop)
      box.addEventListener('pointercancel', drop)
    }
    bank.addEventListener('click', (e) => { const b = e.target.closest('.gl-tile'); if (!skip && b && !b.disabled) { mine.push(Number(b.dataset.i)); playCue('tap'); draw() } })
    answer.addEventListener('click', (e) => { const b = e.target.closest('.gl-tile'); if (!skip && b && !b.disabled) { mine.splice(Number(b.dataset.n), 1); playCue('tap'); draw() } })
    at.append(answer, bank)
    draw()
  },

  /** Tap them one after another: each gets its number. */
  steps(step, at, on) {
    at.append(question(step.q))
    const list = make('<div class="gl-steps"></div>')
    let mine = []
    let over = false
    const draw = () => {
      list.innerHTML = (over ? step.right : step.tiles).map((t) => {
        const n = mine.indexOf(t) + 1
        return `<button type="button" class="gl-step ${over ? 'is-good' : n ? 'is-put' : ''}" ${over ? 'disabled' : ''} aria-label="${t}${n ? `, number ${n}` : ''}"><em>${n || ''}</em>${t}</button>`
      }).join('')
      if (!over) on.left(step.right.length - mine.length, step.right.length, null, check)
    }
    const finish = () => { over = true; mine = step.right; draw() }
    const check = () => {
      if (mine.every((t, i) => t === step.right[i])) { finish(); on.right(); return }
      if (!on.wrong()) { finish(); return }
      // What is right from the start keeps its number.
      const good = mine.findIndex((t, i) => t !== step.right[i])
      mine = mine.slice(0, good)
      draw()
    }
    list.addEventListener('click', (e) => {
      const b = e.target.closest('.gl-step')
      if (!b || b.disabled) return
      const t = b.lastChild.textContent
      mine = mine.includes(t) ? mine.filter((m) => m !== t) : [...mine, t]
      playCue('tap')
      draw()
    })
    at.append(list)
    draw()
  },

  touch(step, at, on) {
    at.append(question(step.q))
    let over = false
    const body = touchBody((part) => {
      if (over) return
      if (part === step.right) { over = true; body.mark(part, true); on.right(); return }
      body.mark(part, false)
      if (!on.wrong(`That’s the ${PART_NAMES[part].toLowerCase()}.`)) { over = true; body.mark(step.right, true) }
    })
    at.append(body.box)
    on.picture(body)
  },

  label(step, at, on) {
    at.append(question(step.only ? 'Now label the ones you missed.' : step.q))
    const open = step.only ?? step.parts
    const names = step.names.filter((n) => open.some((p) => PART_NAMES[p] === n))
    const put = Object.fromEntries(step.parts.filter((p) => !open.includes(p)).map((p) => [p, PART_NAMES[p]]))
    const fixed = new Set(Object.keys(put))
    let held = null
    const body = labelBody(step.parts, (part) => {
      if (fixed.has(part)) return
      if (held) { for (const p in put) if (put[p] === held) delete put[p]; put[part] = held; held = null } else if (put[part]) delete put[part]
      else return
      playCue('tap')
      draw()
    })
    const bank = make('<div class="gl-tiles is-bank is-names"></div>')
    const draw = () => {
      const used = Object.values(put)
      bank.innerHTML = names.map((n) => `<button type="button" class="gl-tile" aria-pressed="${n === held}" ${used.includes(n) ? 'disabled' : ''}>${n}</button>`).join('')
      step.parts.forEach((part, i) => {
        const b = body.boxOf(part)
        b.textContent = put[part] ?? ''
        b.classList.toggle('is-full', Boolean(put[part]))
        b.classList.toggle('is-good', fixed.has(part))
        b.classList.toggle('is-waiting', Boolean(held) && !fixed.has(part))
        b.setAttribute('aria-label', `Box ${i + 1}, ${put[part] ?? 'empty'}`)
      })
      if (fixed.size < step.parts.length) on.left(step.parts.filter((p) => !put[p]).length, open.length, null, check)
    }
    const finish = () => { for (const p of step.parts) { put[p] = PART_NAMES[p]; fixed.add(p) } bank.hidden = true; draw() }
    const check = () => {
      const missed = step.parts.filter((p) => put[p] !== PART_NAMES[p])
      if (!missed.length) { finish(); on.right(); return }
      if (!on.wrong('', missed)) { finish(); return }
      for (const p of step.parts) { if (missed.includes(p)) delete put[p]; else fixed.add(p) }
      draw()
    }
    bank.addEventListener('click', (e) => {
      const b = e.target.closest('.gl-tile')
      if (!b || b.disabled) return
      held = held === b.textContent ? null : b.textContent
      playCue('tap')
      draw()
    })
    at.append(body.box, bank)
    on.picture(body)
    draw()
  },
}

export const asks = (step) => Boolean(step.hint)
export const drawStep = (step, at, on) => KINDS[step.kind](step, at, on)
