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
 *         steps    step by step through one part
 *         brief    one line, then back to the corner
 */
import { LINES } from './lines.js'
import { findPlace, isChosen, pageNow, valueOf } from './findPlace.js'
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
const TO_CHANGE = 2600 // time to choose something else, when a choice was made already
const READ = 330 // for each word, when nothing is heard
const WAITS_FOR_PAGE = 2500 // then Puff says that the place is not here

const SAMPLE = 'locked.unlock'

const CORNER = { mode: 'corner', part: null, n: 0, words: '', act: 'done', place: null, scene: null, setupStep: null, paused: false, done: false, missing: false }

/**
 * @param {object} o
 * @param {{speak: Function, hush: Function, isTalking: () => boolean}} o.talk
 * @param {() => boolean} o.silent  nothing is heard: the sound is off, or this device has no voice
 * @param {() => Document} [o.doc]
 */
export function createGuide({ talk, silent = () => false, doc = () => document }) {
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
  let then = null // what comes when Puff has finished speaking
  let readBy = 0
  let timer = 0
  let beat = 0
  let leaving = 0
  const listeners = new Set()

  const set = (next) => { state = { ...state, ...next }; listeners.forEach((tell) => tell()) }
  const later = (ms, what) => { clearTimeout(timer); timer = setTimeout(what, ms) }

  function say(words, act, next = null) {
    clearTimeout(timer)
    then = next
    readBy = Date.now() + (silent() ? words.split(/\s+/).length * READ : 0)
    from = Date.now()
    share = 0
    talk.speak('puff', words)
    set({ words, act, paused: false })
  }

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
    set({ place, done: false, missing: false })
    look()
  }
  /** How much of the line has been said. With no sound it goes by the time it takes to read. */
  function said() {
    if (!from) return 0
    if (silent()) return Math.min(1, (Date.now() - from) / Math.max(1, readBy - from))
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
    if (found !== el) { el = found; before = valueOf(el) }
    const named = namedNow()
    lamp = named === state.place ? el : named ? findPlace(page, named) : null
    const missing = !el && Date.now() - since > WAITS_FOR_PAGE
    if (missing !== state.missing) set({ missing })
  }

  /* ── Going on by itself ──────────────────────────────────────── */

  function tick() {
    look()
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
  const waiting = () => state.mode === 'steps' && !state.done && !state.paused

  function done() {
    if (state.mode !== 'steps' || state.done) return
    set({ done: true })
    then = null
    talk.hush()
    later(AFTER_DONE, next)
  }

  function onClick(e) {
    if (state.mode !== 'steps' || state.done || !el || !(e.target instanceof Element)) return
    const page = pageNow(doc(), inBars())
    if (orElse(looks ?? []).some((name) => findPlace(page, state.part.places[name])?.contains(e.target))) { done(); return }
    const inIt = el.contains(e.target) || (el.id && e.target.closest(`label[for="${CSS.escape(el.id)}"]`))
    if (!inIt) return
    // Someone who has begun is not hurried on.
    then = null
    clearTimeout(timer)
    const kind = kindOf()
    if (kind === 'select' || kind === 'box') return
    if ((kind === 'choice' || kind === 'tabs') && !e.target.closest('button, a, label, input, [role=radio], [role=tab], [role=option]')) return
    done()
  }
  function onChange(e) {
    if (state.mode === 'steps' && !state.done && el && (el === e.target || el.contains(e.target)) && kindOf() !== 'box') done()
  }
  function onLeaveBox(e) {
    if (state.mode === 'steps' && !state.done && el === e.target && kindOf() === 'box' && el.value?.trim() && el.value !== before) done()
  }

  function start() {
    if (beat) return
    beat = setInterval(tick, BEAT)
    // In the capture phase: a button may be gone from the page once its own click has been handled.
    doc().addEventListener('click', onClick, true)
    doc().addEventListener('change', onChange, true)
    doc().addEventListener('focusout', onLeaveBox, true)
  }
  function stop() {
    clearInterval(beat)
    beat = 0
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
      if (how === 'go') later(TO_LOOK, next)
      else if (['select', 'choice'].includes(kindOf()) && isChosen(el)) later(TO_CHANGE, next)
    })
  }
  const next = () => step(state.n + 1)
  function ending() {
    clear()
    set({ mode: 'end', place: null })
    say(LINES.more, 'done')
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
      start()
      // The shell comes back within a moment when a teacher goes to another page. If not, they have left.
      return () => { go = () => {}; leaving = setTimeout(() => { guide.corner(); stop() }, 3000) }
    },
    /** The box under the light, for drawing round it. */
    lit: () => lamp,
    destroy() { clear(); clearTimeout(leaving); stop(); listeners.clear() },
    /** Says one of its lines over what is on the screen. */
    say(name) { clear(); say(LINES[name], 'ponder') },

    corner() { clear(); set(CORNER) },
    brief(name, act = 'remember') { clear(); set({ ...CORNER, mode: 'brief' }); say(LINES[name], act, guide.corner) },
    welcome() { clear(); set({ ...CORNER, mode: 'welcome' }); say(LINES.hello, 'done') },
    setup() { clear(); set({ ...CORNER, mode: 'setup' }); say(LINES.name, 'example'); set({ setupStep: 'name' }) },
    /** The profile is saved: on to a lesson plan with everything filled in. `early`: nursery or reception. */
    setupSaved({ early = false } = {}) { scene('plan', early ? LINES.planEce : LINES.plan) },
    lookAround() { scene('planning') },
    help() { clear(); set({ ...CORNER, mode: 'help', part: partAt(here().pathname, here().search) }); say(LINES.help, 'done') },
    more() { set({ mode: 'more' }) },
    /** Opens a part and says what it is for. */
    explain(id) {
      const part = partOf(id)
      clear()
      const { pathname, search } = here()
      if (!isAway(part) && partAt(pathname, search)?.id !== id) go(part.route)
      set({ ...CORNER, mode: 'menu', part })
      say(part.what, 'done', () => {
        const more = isSample() ? sampleWords(part) : part.fills
        if (more) say(more, 'remember')
      })
    },
    menu() { clear(); set({ mode: 'menu', place: null }); say(LINES.asks, 'ponder') },
    list(mode) { clear(); set({ mode, place: null }); say(mode === 'places' ? LINES.places : LINES.asks, 'ponder') },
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
      if (isSample()) { point(state.part.places[SAMPLE]); say(sampleWords(state.part), 'remember') } else step(0)
    },
    next() { clear(); if (state.mode === 'look') scene(LOOK[state.scene].then ?? 'finish'); else next() },
    back() { clear(); step(Math.max(0, state.n - 1)) },
    again() {
      const kept = then
      const words = state.words
      talk.hush()
      clearTimeout(timer)
      talk.speak('puff', words)
      then = kept
      set({ paused: false })
    },
    pause() { talk.hush(); clearTimeout(timer); set({ paused: true }) },
    goOn() {
      if (state.mode === 'look') { const s = LOOK[state.scene]; say(state.words, state.act, s.then ? () => scene(s.then) : null) } else step(state.n)
    },
    /** The sound was turned on or off. */
    soundChanged() { if (state.words && !silent()) guide.again(); else talk.hush() },
  }
  return guide
}

/** Whether Puff goes on alone from here, so that it needs a Pause. */
export const goesOnAlone = (state) => (state.mode === 'look' && Boolean(LOOK[state.scene]?.then)) || (state.mode === 'steps' && state.part.steps[state.n]?.[2] === 'go')
