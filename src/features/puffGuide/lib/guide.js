/**
 * Puff's guide: what it says when, what it lights, and what it waits for.
 *
 * It lives outside React because the teacher shell is mounted again when a
 * teacher goes from a studio to Settings, and Puff should not lose its place
 * (or its sentence) on the way. PuffGuide.jsx shows `state` and calls the
 * functions below.
 *
 *   mode  corner   it stands and blinks
 *         welcome  the first screen of a new account
 *         setup    beside the Teaching Profile setup
 *         look     Home, part by part, and the first lesson plan
 *         help, more, menu, end, rest, places, asks   the buttons under the bubble
 *         steps    step by step through one part. Where something is filled in already (`chosen`) Puff
 *                  waits until the teacher keeps it or changes it, and it goes along when the teacher
 *                  presses the place of another step
 *         brief    one line, then back to the corner
 *         answer   what a teacher asked, and what Puff says to it (asking.js): `asked`, `thinking`, `reply`
 *   own      only Puff's own voice says this line, never the device's
 *   offer    in the corner, for a teacher who seems stuck: the part, and the step to begin with
 *   written  this line is not spoken
 */
import { LINES } from './lines.js'
import { ASK } from './askLines.js'
import { hereIs } from './pageNames.js'
import { findPlace, isAnswered, isPressed, isSeveral, opensAgain, pageNow, valueOf } from './findPlace.js'
import { orElse, placeAt, restAt } from './looks.js'
import { isAway, partAt, partOf } from './partAt.js'

const LOOK = {
  plan: { page: '/teacher/lesson-plans/new', at: ['select', 'Class'], act: 'done', then: 'topic' },
  topic: { page: '/teacher/lesson-plans/new', at: ['button', 'Next: Topic'], act: 'key', then: 'planning' },
  planning: { page: '/teacher', at: ['text', 'Planning'], act: 'check', then: 'tests' },
  tests: { page: '/teacher', at: ['text', 'Assessment'], act: 'check', then: 'bar' },
  bar: { page: '/teacher', at: ['at', '', '[data-tour="nav"]'], act: 'key', then: 'finish' },
  finish: { page: '/teacher', act: 'done' },
}
const SETUP = { name: 'example', school: 'check', teach: 'ponder', form: 'ponder', term: 'remember', review: 'check' }

const BEAT = 200 // how often the page is looked at while Puff points at something
const AFTER_DONE = 750 // the teacher sees that it was right before Puff goes on
const TO_LOOK = 1300 // time to look at a part that only has to be seen
const TO_SEE = 2200 // time to see what was chosen, and to choose again
const SETTLE = 400 // a press changes a choice at once: what it was before is read after that
const READ = 330 // for each word, when nothing is heard
const WAITS_FOR_PAGE = 2500 // then Puff says that the place is not here

const ANSWERS = ['select', 'choice', 'box', 'toggle'] // what a teacher fills in, and what may be filled in already
const OPENED = 3000 // a page that comes this soon after a press was opened by it
const IDLE = 45000 // so long without a touch on a form that is still empty: Puff offers its help
const OFFER_STAYS = 60000
const LISTENS = 300000 // so long after Puff was heard its offer is spoken too. Otherwise a class may be listening.
const ACTS = ['pointerdown', 'keydown', 'wheel', 'touchmove', 'input']
const MENUS = ['help', 'more', 'menu', 'end', 'rest', 'places', 'asks', 'steps']
const SAMPLE = 'locked.unlock'

const CORNER = { mode: 'corner', part: null, n: 0, words: '', act: 'done', place: null, scene: null, setupStep: null, paused: false, done: false, missing: false, chosen: false, offer: null, written: false, asked: '', thinking: false, reply: null, own: false }

/**
 * @param {object} o
 * @param {{speak: Function, hush: Function, isTalking: () => boolean}} o.talk
 * @param {() => boolean} o.silent  nothing is heard, because the sound is off. For one line that is not heard: unheard()
 * @param {ReturnType<import('./learned.js').createLearned>} o.learned  what this teacher knows already
 * @param {() => Document} [o.doc]
 */
export function createGuide({ talk, learned, silent = () => false, doc = () => document }) {
  let state = CORNER
  let go = () => {} // to another page
  let here = () => ({ pathname: '/', search: '' })
  let el = null // the box or button that this line is about, and that Puff waits for
  let lamp = null // the one under the light: another one while the line names that one
  let looks = null // the places the line names, one after the other (looks.js)
  let at = null // the name of the line's own place
  let from = 0 // when Puff began to say it, or 0 when it has not yet
  let share = 0 // how much of it has been said
  let before = '' // what stood in it
  let since = 0 // when the look for it began
  let settled = 0 // until then `before` is not known yet
  let doneAt = 0
  let saying = ''
  let lost = false // this line is not heard, for another reason than the switch
  let then = null // what comes when Puff has finished speaking
  let readBy = 0
  let timer = 0
  let beat = 0
  let leaving = 0
  let stood = null // the part whose page the teacher is on
  let pressedAt = 0 // the last press on the page,
  let asAsked = false // and whether it was on what Puff had asked for
  let actedAt = 0 // the last sign of the teacher
  let offeredAt = 0
  let heardAt = -Infinity
  const listeners = new Set()

  const set = (next) => { state = { ...state, ...next }; listeners.forEach((tell) => tell()) }
  const later = (ms, what) => { clearTimeout(timer); timer = setTimeout(what, ms) }

  const toRead = (words) => words.split(/\s+/).length * READ

  // An answer, and the lines round it, in Puff's own voice or not at all.
  const speak = (words) => (state.own ? talk.speak('puff', words, 0, { recorded: true }) : talk.speak('puff', words))
  function say(words, act, next = null) {
    clearTimeout(timer)
    then = next
    saying = words
    lost = false
    readBy = Date.now() + (silent() ? toRead(words) : 0)
    from = Date.now()
    share = 0
    speak(words)
    set({ words, act, paused: false, written: false })
  }
  /** A line that is only written: there is nothing to hear, and nothing comes after it. */
  function write(words, act) {
    clearTimeout(timer)
    then = null
    talk.hush()
    set({ words, act, paused: false, written: true })
  }
  /** Aloud when it is recorded, and otherwise only written: then it stays for as long as it takes to read. */
  function sayIfRecorded(words, act, next = null) {
    if (!silent() && talk.isRecorded?.('puff', words)) { say(words, act, next); return }
    write(words, act)
    if (next) later(Math.max(TO_SEE, toRead(words)), next)
  }
  /** The small lines between the buttons are the same each time, so they are spoken once a day. */
  function sayOnce(name, act) { if (silent() || learned.due(name)) say(LINES[name], act); else write(LINES[name], act) }

  /* ── The light ───────────────────────────────────────────────── */

  /** `name` and `path` are for a line about a part: its place there, and the places it names. */
  function point(place, name = null, path = null) {
    el = null
    lamp = null
    at = name
    looks = path ?? null
    share = 0
    from = 0
    since = Date.now()
    set({ place, done: false, missing: false, chosen: false })
    look()
  }
  /** How much of the line has been said. With no sound it goes by the time it takes to read. */
  function said() {
    if (!from) return 0
    if (silent() || lost) return Math.min(1, (Date.now() - from) / Math.max(1, readBy - from))
    if (!talk.isTalking()) return state.paused ? share : 1
    return talk.said?.() ?? share
  }
  /** The place that is named now, or null when it is not on the page. */
  function namedNow() {
    if (!looks) return state.place
    share = said()
    const waits = state.mode === 'steps' && state.part.steps[state.n][2] !== 'go' ? at : null
    const name = share < 1 ? placeAt(looks, state.words, share) : restAt(looks, waits)
    return name && state.part.places[name]
  }
  // Home and the bell are about the menu and the bars too. On any other page those only get in the way:
  // the menu has a "Class List", and so has the page.
  const inBars = () => state.mode === 'look' || ['home', 'notifications', 'account'].includes(state.part?.id)
  function look() {
    if (!state.place) return
    // While a page is on its way in, or a dialog has just opened, it may not be here yet.
    const page = pageNow(doc(), inBars())
    const found = findPlace(page, state.place)
    if (found !== el) { el = found; before = valueOf(el) } else if (Date.now() < settled) before = valueOf(el)
    const named = namedNow()
    lamp = named === state.place ? el : named ? findPlace(page, named) : null
    const missing = !el && Date.now() - since > WAITS_FOR_PAGE
    const chosen = state.mode === 'steps' && isAnswered(el, state.place[0])
    if (missing !== state.missing || chosen !== state.chosen) set({ missing, chosen })
  }

  /* ── Going on by itself ──────────────────────────────────────── */

  function tick() {
    look()
    if (state.mode === 'corner') watch()
    if (state.mode === 'setup') followSetup()
    if (then && !state.paused && !talk.isTalking() && Date.now() >= readBy) {
      const next = then
      then = null
      later(650, next)
    }
    // A choice made in the page's own list, which is not a box of the browser's.
    if (waiting() && el && !el.matches('input, textarea') && kindOf() === 'select' && valueOf(el) !== before) done()
  }
  const kindOf = () => state.place?.[0]
  const waiting = () => state.mode === 'steps' && !state.done && !state.paused && Date.now() >= settled
  /** The boxes and choices that a line asks a teacher to look at. With two of them, a change to one is not the end of it. */
  const answersOf = ([name, , , path]) => [...new Set([name, ...(path ?? []).filter((_, i) => i % 2 === 0)])].filter((n) => ANSWERS.includes(state.part.places[n]?.[0]))

  function done() {
    if (state.mode !== 'steps' || state.done) return
    then = null
    const answer = ANSWERS.includes(kindOf())
    if (answer && answersOf(state.part.steps[state.n]).length > 1) { before = valueOf(el); clearTimeout(timer); return }
    set({ done: true })
    doneAt = Date.now()
    talk.hush()
    later(answer ? TO_SEE : AFTER_DONE, answer ? seen : next)
  }

  /** What was chosen has been seen. Where several can be ticked, the teacher says when it is all of them. */
  function seen() {
    if (kindOf() !== 'choice' || !isSeveral(el)) { next(); return }
    before = valueOf(el)
    set({ done: false })
  }

  /* ── The teacher goes to another step ────────────────────────── */

  /** The step whose own place was pressed: the smallest one, and of the same one the nearest. */
  function stepOf(target) {
    const page = pageNow(doc(), inBars())
    let best = null
    state.part.steps.forEach((s, n) => {
      if (n === state.n) return
      const [name, , how] = s
      const kind = state.part.places[name][0]
      const button = kind === 'button' || kind === 'file'
      // A part of the page that is only shown has much in it that is not Puff's to follow.
      if (!button && !ANSWERS.includes(kind) && (how === 'go' || !target.closest('button, a, [role=button], [role=tab], label, input'))) return
      for (const place of new Set([name, ...answersOf(s)])) {
        const found = findPlace(page, state.part.places[place])
        if (!isPressed(found, target)) continue
        const nearer = !best || (found === best.found ? Math.abs(n - state.n) < Math.abs(best.n - state.n) : best.found.contains(found))
        if (nearer) best = { n, found, answer: ANSWERS.includes(kind) || place !== name, button }
      }
    })
    return best
  }
  /** Puff explains it there, and goes on from there. A button that was pressed has nothing more to wait for. */
  function goTo({ n, answer, button }) {
    const go = state.part.steps[n][2] === 'go'
    clear()
    settled = Date.now() + SETTLE
    step(n)
    if (!answer && !(button && go)) done()
  }

  function onClick(e) {
    if (!(e.target instanceof Element) || e.target.closest('[data-puff]')) return
    pressedAt = Date.now()
    asAsked = false
    if (state.mode === 'corner') onOwn(e.target)
    if (state.mode !== 'steps') return
    const page = pageNow(doc(), inBars())
    const mine = isPressed(el, e.target)
    const alike = !mine && [...(looks ?? [])].some((name, i) => i % 2 === 0 && state.part.places[name] && isPressed(findPlace(page, state.part.places[name]), e.target))
    // In a part of the page that is only shown there may be the box of another step.
    const other = mine && (kindOf() === 'button' || ANSWERS.includes(kindOf())) ? null : !alike && stepOf(e.target)
    if (other && (!mine || (other.answer && other.found !== el && el.contains(other.found)))) { asAsked = true; goTo(other); return }
    if (!mine && !alike) return
    asAsked = true
    if (state.done) {
      // Still at it: the teacher is not hurried on. The click that comes with a change is not another one.
      if (!ANSWERS.includes(kindOf()) || Date.now() - doneAt < 300) return
      set({ done: false })
      before = valueOf(el)
    }
    // Someone who has begun is not hurried on.
    then = null
    clearTimeout(timer)
    if (orElse(looks ?? []).some((name) => isPressed(findPlace(page, state.part.places[name]), e.target))) { done(); return }
    if (!mine) return
    const kind = kindOf()
    if (kind === 'select' || kind === 'box') return
    const pressed = e.target.closest('button, a, label, input, [role=radio], [role=tab], [role=option]')
    if ((kind === 'choice' || kind === 'tabs') && (!pressed || opensAgain(pressed))) return
    done()
  }
  function onChange(e) {
    if (state.mode !== 'steps' || !(e.target instanceof Element) || e.target.closest('[data-puff]')) return
    if (!el?.contains(e.target)) {
      // Another step's box, filled in without a press on it, as with the Tab key.
      const other = !state.done && !e.target.matches('[type=checkbox], [type=radio]') && stepOf(e.target)
      if (other?.answer) { goTo(other); done() }
      return
    }
    if (kindOf() === 'box' || (Date.now() < settled && !e.target.matches('select'))) return
    if (state.done) later(TO_SEE, seen)
    else done()
  }
  function onLeaveBox(e) {
    if (state.mode === 'steps' && !state.done && el === e.target && kindOf() === 'box' && el.value?.trim() && el.value !== before) done()
  }

  /* ── A teacher who works alone, or is stuck ──────────────────── */

  /** The first box or choice of this part that is on the page and still empty. */
  function emptyStep(part) {
    const page = pageNow(doc())
    return part.steps.findIndex(([name, , how]) => {
      const kind = part.places[name][0]
      if (how === 'go' || !['select', 'choice', 'box'].includes(kind)) return false
      const found = findPlace(page, part.places[name])
      return found && !found.disabled && !isAnswered(found, kind)
    })
  }
  /** Whoever presses the last button of the steps without Puff knows how it goes. */
  function onOwn(target) {
    const last = stood?.steps.filter(([name, , how]) => how !== 'go' && stood.places[name][0] === 'button').at(-1)
    if (last && isPressed(findPlace(pageNow(doc()), stood.places[last[0]]), target)) learned.learn(stood.id, 'steps')
  }
  function watch() {
    if (state.offer) { if (Date.now() - offeredAt > OFFER_STAYS) set({ offer: null }); return }
    if (doc().hidden || !stood || isAway(stood) || Date.now() - actedAt < IDLE) return
    actedAt = Date.now() // it is looked at once in a while, not at every beat
    if (!learned.mayOffer(stood.id) || doc().querySelector('[aria-modal=true], [data-puff-sample]')) return
    const n = emptyStep(stood)
    if (n < 0) return
    offeredAt = Date.now()
    learned.offered(stood.id)
    set({ offer: { part: stood, n } })
    if (!silent() && Date.now() - heardAt < LISTENS) talk.speak('puff', LINES.offer)
  }
  function onAct(e) {
    if (e.target instanceof Element && e.target.closest('[data-puff]')) return
    actedAt = Date.now()
    if (e.type === 'keydown' && e.key === 'Enter') { pressedAt = actedAt; asAsked = false }
    // Whoever begins to fill it in needs no offer.
    if (state.offer && e.type === 'input') { talk.hush(); set({ offer: null }) }
  }

  function start() {
    if (beat) return
    ACTS.forEach((how) => doc().addEventListener(how, onAct, { capture: true, passive: true }))
    beat = setInterval(tick, BEAT)
    // In the capture phase: a button may be gone from the page once its own click has been handled.
    doc().addEventListener('click', onClick, true)
    doc().addEventListener('change', onChange, true)
    doc().addEventListener('focusout', onLeaveBox, true)
  }
  function stop() {
    clearInterval(beat)
    beat = 0
    stood = null
    ACTS.forEach((how) => doc().removeEventListener(how, onAct, { capture: true }))
    doc().removeEventListener('click', onClick, true)
    doc().removeEventListener('change', onChange, true)
    doc().removeEventListener('focusout', onLeaveBox, true)
  }

  function clear() {
    clearTimeout(timer)
    then = null
    el = null
    lamp = null
    looks = null
    talk.hush()
  }

  /* ── Step by step ────────────────────────────────────────────── */

  // On Free and the Free starter some tools show only a sample (app/guards/LockedStudio.jsx): there is nothing to go through.
  const isSample = () => Boolean(state.part?.places[SAMPLE] && doc().querySelector('[data-puff-sample]'))
  const sampleWords = (part) => part.asks.find(([at]) => at === SAMPLE)[2]

  function step(n) {
    const { steps, places } = state.part
    if (n >= steps.length) { ending(); return }
    const [name, words, how, path] = steps[n]
    set({ mode: 'steps', n, words })
    point(places[name], name, path)
    say(words, 'check', () => {
      // What is filled in already stays with the teacher: "Keep it" goes on.
      if (how === 'go' && !state.chosen) later(TO_LOOK, next)
    })
  }
  const next = () => step(state.n + 1)
  function ending() {
    clear()
    learned.learn(state.part.id, 'steps')
    set({ mode: 'end', place: null, chosen: false })
    sayOnce('more', 'done')
  }

  /* ── The setup and the look around ───────────────────────────── */

  // The setup says on the page which of its steps is open (TeachingProfileWizard.jsx).
  function followSetup() {
    const at = [...doc().querySelectorAll('[data-puff-step]')].at(-1)
    if (!at) return
    const now = at.dataset.puffStep
    const wrong = at.dataset.puffWrong === '1' && LINES[`${now}Empty`]
    const added = now === 'teach' && at.dataset.puffAdded === '1'
    const key = `${now}${wrong ? '!' : ''}${added ? '+' : ''}`
    if (key === state.setupStep) return
    set({ setupStep: key })
    say(wrong ? LINES[`${now}Empty`] : added ? LINES.added : LINES[now], wrong ? 'ponder' : SETUP[now])
  }
  function scene(name, words = LINES[name]) {
    const s = LOOK[name]
    const { pathname } = here()
    if (pathname !== s.page) go(s.page)
    clear()
    set({ mode: 'look', scene: name })
    point(s.at ?? null)
    say(words, s.act, s.then ? () => scene(s.then) : null)
  }

  const guide = {
    getState: () => state,
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell) },
    /** The shell is on the page: how to go somewhere, and where the teacher is. */
    connect(navigate, where) {
      clearTimeout(leaving)
      go = navigate
      here = where
      guide.moved()
      start()
      // The shell comes back within a moment when a teacher goes to another page. If not, they have left.
      return () => { go = () => {}; leaving = setTimeout(() => { guide.corner(); stop() }, 3000) }
    },
    /** The box under the light, for drawing round it. */
    lit: () => lamp,
    /** The line that Puff says now is not heard after all: there has to be time to read it. */
    unheard() { lost = true; readBy = Math.max(readBy, from + toRead(saying)) },
    /** Puff's voice is heard now. */
    heard() { heardAt = Date.now() },
    destroy() { clear(); clearTimeout(leaving); stop(); listeners.clear() },
    /** Says one of its lines over what is on the screen. */
    say(name) { clear(); sayOnce(name, 'ponder') },

    corner() { clear(); set(CORNER) },
    brief(name, act = 'remember') { clear(); set({ ...CORNER, mode: 'brief' }); say(LINES[name], act, guide.corner) },
    welcome() { clear(); set({ ...CORNER, mode: 'welcome' }); say(LINES.hello, 'done') },
    setup() { clear(); set({ ...CORNER, mode: 'setup' }); say(LINES.name, 'example'); set({ setupStep: 'name' }) },
    /** The profile is saved: on to a lesson plan with everything filled in. `early`: nursery or reception. */
    setupSaved({ early = false } = {}) { scene('plan', early ? LINES.planEce : LINES.plan) },
    lookAround() { scene('planning') },
    help() { clear(); set({ ...CORNER, mode: 'help', part: partAt(here().pathname, here().search) }); sayOnce('help', 'done') },
    /**
     * The teacher is on another page. With its box open Puff goes along: to a part that is new to this
     * teacher with its explanation, to another one with a question.
     */
    moved({ byBack = false } = {}) {
      const part = partAt(here().pathname, here().search)
      if (part === stood) return
      stood = part
      actedAt = Date.now()
      if (state.offer) set({ offer: null })
      if (!part || !MENUS.includes(state.mode) || state.part === part) return
      // A page that opens by itself, or by the very button Puff asked for, is still part of the same work.
      if (!byBack && (asAsked || Date.now() - pressedAt > OPENED)) return
      if (!learned.knows(part.id)) { guide.explain(part.id); return }
      clear()
      set({ ...CORNER, mode: 'help', part })
      sayOnce('known', 'done')
    },
    takeOffer() {
      const { part, n } = state.offer
      learned.answered(part.id, true)
      clear()
      set({ ...CORNER, mode: 'steps', part })
      step(n)
    },
    noOffer() { talk.hush(); learned.answered(state.offer.part.id, false); set({ offer: null }) },
    more() { set({ mode: 'more' }) },

    /* ── Questions (asking.js) ─────────────────────────────────── */

    think(asked) { clear(); set({ ...CORNER, mode: 'answer', part: stood, asked, thinking: true, own: true }); write(ASK.think, 'ponder') },
    /** `aloud`: its recording is here. Without that a line is spoken only when it is one of the recorded ones. */
    answer({ asked, words, act = 'check', reply = {}, aloud = false }) {
      clear()
      set({ ...CORNER, mode: 'answer', part: stood, asked, reply, own: true })
      if (aloud) say(words, act); else sayIfRecorded(words, act)
    },
    /** The recording of the answer on the screen has come. */
    aloud() { if (state.mode === 'answer') say(state.words, state.act) },
    /** Goes to a page and says its name, then steps aside. No AI and no server. */
    openPage(id, asked = '') {
      const part = partOf(id)
      clear()
      set({ ...CORNER, mode: 'brief', asked, own: true })
      go(part.route)
      sayIfRecorded(hereIs(part), 'key', guide.corner)
    },
    stepsOf(id) { clear(); set({ ...CORNER, mode: 'menu', part: partOf(id) }); guide.steps() },

    /** Opens a part and says what it is for. */
    explain(id) {
      const part = partOf(id)
      clear()
      const { pathname, search } = here()
      if (!isAway(part) && partAt(pathname, search)?.id !== id) go(part.route)
      set({ ...CORNER, mode: 'menu', part })
      say(part.what, 'done', () => {
        learned.learn(id, 'what')
        const more = isSample() ? sampleWords(part) : part.fills
        if (more) say(more, 'remember')
      })
    },
    menu() { clear(); set({ mode: 'menu', place: null }); sayOnce('asks', 'ponder') },
    list(mode) { clear(); set({ mode, place: null }); sayOnce(mode === 'places' ? 'places' : 'asks', 'ponder') },
    /** One box or button, or one question: the light on it, and its words. */
    tell(name, words) {
      clear()
      const { places, asks, more } = state.part
      set({ mode: 'menu', words })
      point(places[name], name, asks.find((a) => a[2] === words)?.[3] ?? more.find((m) => m[1] === words)?.[2])
      say(words, 'check')
    },
    steps() {
      clear()
      learned.learn(state.part.id, 'what')
      if (isSample()) { point(state.part.places[SAMPLE]); say(sampleWords(state.part), 'remember') } else step(0)
    },
    next() { clear(); if (state.mode === 'look') scene(LOOK[state.scene].then ?? 'finish'); else next() },
    back() { clear(); step(Math.max(0, state.n - 1)) },
    again() {
      const kept = then
      const words = state.words
      talk.hush()
      clearTimeout(timer)
      lost = false
      speak(words)
      then = kept
      set({ paused: false, written: false })
    },
    pause() { talk.hush(); clearTimeout(timer); set({ paused: true }) },
    goOn() {
      if (state.mode === 'look') { const s = LOOK[state.scene]; say(state.words, state.act, s.then ? () => scene(s.then) : null) } else step(state.n)
    },
    /** The sound was turned on or off. */
    soundChanged() { if (state.mode === 'answer') { talk.hush(); return } if (state.words && !silent()) guide.again(); else talk.hush() },
  }
  return guide
}

/** Whether Puff goes on alone from here, so that it needs a Pause. */
export const goesOnAlone = (state) => (state.mode === 'look' && Boolean(LOOK[state.scene]?.then)) || (state.mode === 'steps' && !state.chosen && state.part.steps[state.n]?.[2] === 'go')
