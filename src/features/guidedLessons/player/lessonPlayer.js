/**
 * A guided lesson: the screens, and what happens from one step to the next.
 *
 * Drawn straight into the page, as the friends' own players are: a lesson
 * changes many times a second while a friend speaks. The page around it is
 * pages/GuidedLessonPage.jsx.
 *
 *   meet      the friends say who they are, once, before the first lesson
 *   stages    the topic's stages; the lesson starts by itself
 *   lesson    the steps (steps.js)
 *   review    what was missed is asked again, in a fresh question
 *   finished  what was learned
 *   after     another subject, once more, or come back later
 *   bye       a reminder for a day and time the child picks
 *
 * Hands off (the owner, 2026-12): the lesson goes on by itself about a second
 * after the friend has finished speaking, and a child taps only to answer. It
 * never goes on while something is still to be pressed. Three quiet buttons
 * are there meanwhile: pause, hear it again, and next.
 */
import { isMuted, playCue, toggleMute, unlockOnFirstTap } from '../../../utils/soundEffects.js'
import { FRIEND_NAMES, friendIn, getZingReady } from './friend.js'
import { ICONS } from './icons.js'
import { keepOnScreen } from './onScreen.js'
import { asks, bold, drawStep } from './steps.js'
import { createTalk } from '../../../shared/characters/voice/talk.js'

const HOLD = 750 // after the friend has finished: with the quiet around the voices, about a second
const IDLE = 9000 // a child who has stopped is shown what is left
const AFTER_SOUND = 550 // room for the answer sound
const VOICES_IN = 20000 // the longest a lesson waits for its first voices
const NEARLY = ['Not quite, but you can try again.', 'Nearly! Have another go.', 'Good try. Look once more.']
const ROW = { 3: ['three', 'That’s 3 in a row!'], 5: ['six', 'That’s 5 in a row!'] }
const HELLO = [
  ['blop', 'Hi, I’m Blop!', 'hello', '/images/characters/friends/blop-page.webp'],
  ['puff', 'Hello, I’m Puff!', 'close:wave'],
  ['zing', 'Hey, I’m Zing!', 'wave', '/images/characters/friends/zing-start.webp'],
]

const FLOW = `<div class="gl-flow" hidden><button type="button" class="gl-hold"></button><button type="button" class="gl-again-say" aria-label="Hear it again">${ICONS.again}</button><button type="button" class="gl-next"><i></i><span></span>${ICONS.go}</button></div>`
const GUIDE = '<div class="gl-guide"><div class="gl-friend" role="button" tabindex="0"></div><p class="gl-bubble" aria-live="polite"></p></div>'
const SOUND = '<button type="button" class="gl-round gl-sound" aria-label="Voices and sounds"></button>'
const topBar = (words) => `<header class="gl-bar"><button type="button" class="gl-round gl-back" aria-label="${words}">${ICONS.back}</button><b>${words}</b>${SOUND}</header>`

/** Puff's stage, as a picture that gets the height that is left (onScreen.js). */
const stagePicture = (box) => ({ box, least: 110, tall: () => Math.max(160, Math.min(310, window.innerHeight * 0.31)), size() {} })

/** A question as it is read out. */
const question = (step) => [step.only ? 'Now label the ones you missed.' : step.q, step.kind === 'gap' ? `${step.line[0]}, hmm, ${step.line[1]}` : ''].join(' ')

/**
 * @param {HTMLElement} app
 * @param {object} with_
 *   lesson   from lib/catalogue.js
 *   steps    from lib/content/
 *   voices   from services/friendVoices.js
 *   kept     { met, done, place } from lib/progressStore.js
 *   on       met(), place(place|null), done(), leave(), remind({day, time})
 */
export function createLessonPlayer(app, { lesson, steps, voices, kept, on }) {
  let friend = null
  let timers = []
  let spoken = null // the line on this screen: [who, words said aloud]
  let done = kept.done
  let place = kept.place
  let askToLeave = null // in a lesson: asks first

  const onScreen = keepOnScreen(app)

  const later = (what, ms) => timers.push(setTimeout(what, ms))
  const $ = (selector) => app.querySelector(selector)
  const press = (selector, what) => app.querySelectorAll(selector).forEach((el) => el.addEventListener('click', () => what(el)))

  const talk = createTalk(voices, {
    noVoice() {
      const under = $('.gl-guide') ?? $('.gl-title')
      under?.insertAdjacentHTML('afterend', '<p class="gl-no-voice">The voices need internet, and this device has no voice of its own. You can read along instead.</p>')
    },
    // The browser wants a tap first: the lesson waits for one instead of starting unheard.
    blocked() { if (app.dataset.screen === 'stages') waitForStart() },
  })

  /* ── Hands off ───────────────────────────────────────────────── */

  let coming = null // { what, ms, left, since, most }
  let paused = false
  let waits = null // the child has several to press: { idle, since, times }

  /** With no sound the words have to be read: a little longer for a long line. */
  const toRead = () => (isMuted() && spoken ? Math.max(0, spoken[1].split(' ').length * 330 - 2600) : 0)

  function auto(what, ms = HOLD, words = 'Next') {
    noAuto()
    const wait = ms + toRead()
    coming = { what, ms: wait, left: wait, since: Date.now(), most: 8000 + 140 * (spoken?.[1].length ?? 0) }
    if (paused) friend?.carryOn()
    paused = false
    $('.gl-flow').hidden = false
    $('.gl-next span').textContent = words
    const main = $('.gl-foot > .gl-main')
    if (main) main.hidden = true
    showPause()
  }

  function noAuto() {
    coming = null
    waits = null
    for (const el of app.querySelectorAll('.gl-flow,.gl-left')) el.hidden = true
  }

  /** Several things to press: a dot for each, and how many are left. It never goes on before all are done. */
  function left(n, of, idle, check) {
    if (!n) { auto(check, 1100, 'Check'); return }
    noAuto()
    waits = { idle: idle ?? sayAgain, since: Date.now(), times: 0 }
    const el = $('.gl-left')
    el.hidden = false
    el.innerHTML = `<span aria-hidden="true">${Array.from({ length: of }, (_, i) => `<i class="${i < of - n ? 'is-done' : ''}"></i>`).join('')}</span><b>${n} left</b>`
  }

  const showTime = () => { $('.gl-next i').style.transform = `scaleX(${1 - coming.left / coming.ms})` }
  function showPause() {
    const b = $('.gl-hold')
    b.innerHTML = paused ? ICONS.play : ICONS.pause
    b.classList.toggle('is-paused', paused)
    b.setAttribute('aria-label', paused ? 'Carry on' : 'Pause')
    showTime()
  }
  const startAgain = () => { coming.left = coming.ms; coming.since = Date.now() }
  function goOn() { const { what } = coming; coming = null; what() }

  let ticked = Date.now()
  const ticker = setInterval(() => {
    const gone = Math.min(200, Date.now() - ticked)
    ticked = Date.now()
    const held = document.hidden || $('.gl-sheet')
    if (waits && !coming) {
      if (held || talk.isTalking()) waits.since = Math.max(waits.since, Date.now() - 500)
      else if (Date.now() - waits.since > IDLE * (1 + waits.times)) { waits.times += 1; waits.since = Date.now(); waits.idle() }
    }
    if (!coming || paused || held) return
    // A device voice that never says it has ended does not hold the lesson up for ever.
    if (talk.isTalking() && Date.now() - coming.since < coming.most) {
      if (coming.left !== coming.ms) { coming.left = coming.ms; showTime() }
      return
    }
    coming.left -= gone
    if (coming.left <= 0) goOn()
    else showTime()
  }, 50)

  function flowButtons() {
    if (!$('.gl-flow')) return
    press('.gl-hold', () => {
      if (!coming) return
      paused = !paused
      if (paused) { talk.hush(); friend?.pause() } else { friend?.carryOn(); startAgain(); sayAgain() }
      showPause()
    })
    press('.gl-again-say', () => {
      if (coming) { startAgain(); if (paused) { paused = false; friend?.carryOn() } showPause() }
      sayAgain()
    })
    press('.gl-next', () => { if (coming) { playCue('tap'); goOn() } })
  }

  const onHide = () => {
    if (document.hidden) talk.hush()
    else if (coming && !paused) { coming.since = Date.now(); sayAgain() }
  }
  const onKey = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    if (e.target.classList.contains('gl-friend') && e.target.getAttribute('role') === 'button') { e.preventDefault(); sayAgain() }
  }
  document.addEventListener('visibilitychange', onHide)
  app.addEventListener('keydown', onKey)

  /* ── Speaking ────────────────────────────────────────────────── */

  /** The friend says it aloud, and its lips move with it. */
  function speak(who, words, wait) {
    spoken = [who, words]
    talk.speak(who, words, wait)
    friend?.talk()
  }
  function sayAgain() { if (spoken) speak(...spoken) }

  /**
   * The friend speaks. `aloud` is what it says when that is more than the bubble holds
   * (Zing also reads the question), `wait` leaves room for a sound before it.
   */
  function say(who, act, words, aloud = words, wait = 0) {
    show(who, act, words)
    speak(who, aloud, wait)
  }
  function show(who, act, words) {
    const guide = $('.gl-guide')
    guide.dataset.who = who
    guide.querySelector('.gl-bubble').innerHTML = `<span>${bold(words)}</span>`
    friend.show(who, act)
  }

  /** A new screen: everything of the old one goes, and its timers with it. */
  function screen(name, html) {
    friend?.leave()
    friend = null
    talk.hush()
    spoken = null
    coming = null
    waits = null
    paused = false
    askToLeave = null
    timers.forEach(clearTimeout)
    timers = []
    app.dataset.screen = name
    app.innerHTML = html
    window.scrollTo(0, 0)
    onScreen.fresh()
    const host = $('.gl-friend')
    if (host && name !== 'meet') friend = friendIn(host, talk, () => sayAgain())
    const sound = $('.gl-sound')
    if (sound) {
      const show = () => { sound.innerHTML = isMuted() ? ICONS.quiet : ICONS.sound; sound.setAttribute('aria-pressed', String(!isMuted())) }
      show()
      sound.addEventListener('click', () => { toggleMute(); show(); if (isMuted()) talk.hush(); else sayAgain() })
    }
    $('.gl-bubble')?.addEventListener('click', () => sayAgain())
    flowButtons()
  }

  /* ── The first time ──────────────────────────────────────────── */

  /** Once only, before the first lesson. The press is what lets a phone make sounds. */
  function meet() {
    screen('meet', `${topBar('Lessons')}<main><h1 class="gl-title">Meet your friends</h1>
      <div class="gl-foot is-top">${FLOW}<button type="button" class="gl-main gl-start">Say hello</button></div>
      ${HELLO.map(([who, , , still]) => `<div class="gl-pal" data-who="${who}"><div class="gl-friend" role="img" aria-label="${FRIEND_NAMES[who]}">${still ? `<img src="${still}" alt="">` : ''}</div><p class="gl-pal-says" aria-live="polite"></p></div>`).join('')}</main>`)
    const cast = Object.fromEntries(HELLO.map(([who]) => [who, friendIn($(`.gl-pal[data-who=${who}] .gl-friend`), talk)]))
    cast.puff.show('puff', 'close:stand')
    let now = 'blop'
    const all = (what) => () => Object.values(cast).forEach((f) => f[what]())
    friend = { leave: all('leave'), talk: () => cast[now].talk(), pause: () => cast[now].pause(), carryOn: () => cast[now].carryOn() }
    const hello = (i) => {
      const [who, words, act] = HELLO[i]
      now = who
      const pal = $(`.gl-pal[data-who=${who}]`)
      pal.classList.add('is-on')
      pal.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      pal.querySelector('.gl-pal-says').innerHTML = `${words.replace(`${FRIEND_NAMES[who]}!`, '')}<b>${FRIEND_NAMES[who]}!</b>`
      cast[who].show(who, act)
      speak(who, words, 250)
      if (i < HELLO.length - 1) auto(() => hello(i + 1), 600)
      else auto(stages, 1000, 'Let’s learn')
    }
    press('.gl-back', () => on.leave())
    press('.gl-start', () => { playCue('tap'); on.met(); hello(0) })
  }

  /* ── The topic ───────────────────────────────────────────────── */

  function stages() {
    const names = [lesson.title, ...lesson.next]
    screen('stages', `${topBar('Lessons')}<main>${GUIDE}
      <h1 class="gl-title">${lesson.topic}</h1>
      <ol class="gl-stages">${names.map((n, i) => `<li class="${i ? '' : done ? 'is-done' : 'is-now'}"><span class="gl-num">${!i && done ? ICONS.tick : i + 1}</span><b>${n}</b></li>`).join('')}</ol>
      <p class="gl-note">Stages 2 to ${names.length} are coming soon.</p>
    </main><footer class="gl-foot">${FLOW}<button type="button" class="gl-main gl-start"></button><p class="gl-wait" role="status"></p></footer>`)
    const words = place ? 'Carry on' : done ? 'Do stage 1 again' : 'Start'
    $('.gl-start').textContent = words
    press('.gl-back', () => on.leave())
    press('.gl-start', () => { playCue('tap'); run() })
    const hello = place ? 'Welcome back! I kept your place in stage 1.' : done ? 'Stage 1 is done!' : 'We’ll take it one stage at a time. Ready?'
    show('blop', 'hello', hello)
    // On a slow network the voices are a moment behind. A child who does not want to wait presses Start.
    const wait = $('.gl-wait')
    const soon = setTimeout(() => { wait.textContent = 'Getting the voices ready…' }, 600)
    voices.ready(VOICES_IN).then(() => {
      clearTimeout(soon)
      if (!wait.isConnected) return
      wait.textContent = ''
      speak('blop', hello)
      // A stage that is done waits to be asked for.
      if ((!done || place) && !wait.dataset.stay) auto(run, HOLD, words)
    })
  }
  function waitForStart() {
    noAuto()
    const wait = $('.gl-wait')
    if (wait) wait.dataset.stay = '1'
    const start = $('.gl-start')
    if (start) start.hidden = false
  }

  /* ── The lesson ──────────────────────────────────────────────── */

  /** What was missed is kept as { n, only }, so a place can be kept on the device. */
  const againOf = ({ n, only }) => (only ? { ...steps[n], only } : steps[n].again)

  function run() {
    const missed = [...(place?.missed ?? [])]
    const total = steps.filter(asks).length
    let first = place?.first ?? 0
    let row = 0
    let nearly = 0

    function frame(list, { second = false, start = 0, end }) {
      screen('lesson', `<header class="gl-bar"><button type="button" class="gl-round gl-out" aria-label="Leave the lesson">${ICONS.close}</button>
        <div class="gl-bits ${second ? 'is-second' : ''}" role="progressbar" aria-label="How far you are" aria-valuemin="0" aria-valuemax="${list.length}">${list.map(() => '<i></i>').join('')}</div>
        ${SOUND}</header>
        <div class="gl-room">${GUIDE}<main></main><footer class="gl-foot">${FLOW}<p class="gl-left" role="status" hidden></p></footer></div>`)
      askToLeave = leaveSheet
      press('.gl-out', leaveSheet)

      const at = $('main')
      const bits = [...app.querySelectorAll('.gl-bits i')]
      let i = start - 1

      const next = () => {
        i += 1
        bits.forEach((b, n) => { b.className = n < i ? 'is-done' : n === i ? 'is-now' : '' })
        $('.gl-bits').setAttribute('aria-valuenow', String(i))
        timers.forEach(clearTimeout)
        timers = []
        if (i === list.length) { end(); return }
        // As it was when this step began. Going over the missed ones, the place is the last step's.
        if (!second) { place = i ? { i, first, missed: [...missed] } : null; on.place(place) }
        const step = list[i]
        let tries = 0
        at.textContent = ''
        at.className = `is-${step.kind}`
        $('.gl-guide').classList.toggle('is-stage', step.kind === 'act')
        noAuto()
        if (asks(step)) { const words = second ? 'Here’s another go at it.' : 'Your turn!'; say('zing', 'ready', words, `${words} ${question(step)}`) }
        let picture = step.kind === 'act' ? stagePicture($('.gl-friend')) : null
        drawStep(step, at, {
          say, later, next, auto, left,
          picture(p) { picture = p },
          right() {
            playCue('right')
            if (!tries && !second) { first += 1; row += 1 }
            const [act, cheer] = (!tries && !second && ROW[row]) || ['right', '']
            say('zing', act, [step.yes, cheer].filter(Boolean).join(' '), undefined, AFTER_SOUND)
            auto(next)
          },
          wrong(seen = '', only = undefined) {
            playCue('wrong')
            tries += 1
            row = 0
            if (tries === 1) {
              if (!second) missed.push(only ? { n: i, only } : { n: i })
              say('zing', 'again', [seen || NEARLY[nearly++ % NEARLY.length], step.hint].join(' '), undefined, AFTER_SOUND)
              return true
            }
            say('puff', 'remember', `That’s okay. ${step.why}${second ? '' : ' We’ll come back to it at the end.'}`, undefined, AFTER_SOUND)
            auto(next, 3500) // the right answer stays a moment longer
            return false
          },
        })
        window.scrollTo(0, 0)
        onScreen.fresh(picture)
        at.querySelector('.gl-q')?.focus({ preventScroll: true })
      }
      next()
    }

    const review = () => {
      if (!missed.length) { finished(first, total, 0); return }
      const n = missed.length
      screen('review', `<main>${GUIDE}<h1 class="gl-title">You missed ${n === 1 ? 'one' : n}, and that’s fine</h1><p class="gl-words">Everyone who learns gets some wrong. Let’s try ${n === 1 ? 'one like it' : 'some like them'} now, while it’s fresh.</p></main>
        <footer class="gl-foot">${FLOW}<button type="button" class="gl-link gl-later">Not now</button></footer>`)
      say('puff', 'remember', 'Getting it wrong is how we find out what to learn.')
      auto(() => frame(missed.map(againOf), { second: true, end: () => finished(first, total, n) }), 1500, 'Try again')
      press('.gl-later', () => finished(first, total, 0))
    }
    frame(steps, { start: place?.i ?? 0, end: review })
  }

  function leaveSheet() {
    if ($('.gl-sheet')) return
    talk.hush()
    const box = document.createElement('div')
    box.className = 'gl-sheet'
    box.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="gl-leave"><h2 id="gl-leave">Leave the lesson?</h2><p>Your place is kept, so you can carry on later.</p><button type="button" class="gl-main gl-stay">Keep learning</button><button type="button" class="gl-link gl-go">Leave</button></div>'
    const shut = () => {
      box.remove()
      $('.gl-out')?.focus()
      if (coming) startAgain()
      if (!paused) sayAgain()
    }
    box.addEventListener('click', (e) => {
      if (e.target === box || e.target.closest('.gl-stay')) shut()
      else if (e.target.closest('.gl-go')) on.leave()
    })
    // The phone's Back closes it too: it is handed over as an Escape (backHandlerCore.js).
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); shut() } })
    app.append(box)
    box.querySelector('.gl-stay').focus()
  }

  /* ── The end ─────────────────────────────────────────────────── */

  function finished(first, total, fixed) {
    done = true
    place = null
    on.place(null)
    on.done()
    playCue('fullmarks')
    screen('finished', `<main><div class="gl-friend is-big" role="button" tabindex="0"></div><h1 class="gl-title">Stage 1 done!</h1>
      <p class="gl-words">${first === total ? `You got all ${total} right the first time.` : `You got ${first} of ${total} right the first time${fixed ? `, then went back over the ${fixed === 1 ? 'one' : fixed} you missed` : ''}.`}</p>
      <ul class="gl-learned">${lesson.learned.map((l) => `<li>${ICONS.tick}<span>${l}</span></li>`).join('')}</ul></main>
      <footer class="gl-foot">${FLOW}</footer>`)
    friend.show('zing', 'six')
    speak('zing', `Stage 1 done! ${first === total ? 'You got them all right the first time!' : fixed ? 'And you went back over the ones you missed.' : ''}`, 1300)
    auto(after, 2500)
  }

  function after() {
    screen('after', `<main>${GUIDE}<div class="gl-rows">
      <button type="button" class="gl-row gl-other"><span><b>Another lesson</b><small>Pick a subject</small></span>${ICONS.go}</button>
      <button type="button" class="gl-row gl-once-more"><span><b>Do this stage again</b><small>${lesson.title}</small></span>${ICONS.go}</button>
      <button type="button" class="gl-row gl-bye"><span><b>Come back later</b><small>That’s enough for now</small></span>${ICONS.go}</button></div></main>`)
    say('blop', 'hello', 'Well done! What would you like to do now?')
    press('.gl-other', () => { playCue('tap'); on.leave() })
    press('.gl-once-more', () => { playCue('tap'); run() })
    press('.gl-bye', () => { playCue('tap'); bye() })
  }

  /** The child picks when to be reminded: later today, or tomorrow, and the time. */
  function bye() {
    screen('bye', `<main><div class="gl-friend is-big" role="button" tabindex="0"></div><h1 class="gl-title">See you soon!</h1>
      <button type="button" class="gl-remind" role="switch" aria-checked="false"><span></span><i></i></button>
      <div class="gl-when" hidden>
        <div class="gl-when-day" role="group" aria-label="Which day"><button type="button" data-day="today" aria-pressed="false">Today</button><button type="button" data-day="tomorrow" aria-pressed="true">Tomorrow</button></div>
        <label class="gl-when-time"><span>What time?</span><input type="time" value="16:00" step="300"></label>
        <p class="gl-note" role="status"></p>
      </div></main>
      <footer class="gl-foot"><button type="button" class="gl-second">Back to Lessons</button></footer>`)
    friend.show('blop', 'hello')
    speak('blop', 'See you soon!')
    let day = 'tomorrow'
    let wanted = false
    const when = $('.gl-when')
    const time = when.querySelector('input')
    const show = () => {
      const at = time.value || '16:00'
      $('.gl-remind span').textContent = `Remind me ${day} at ${at}`
      const set = on.remind(wanted ? { day, time: at } : null)
      when.querySelector('.gl-note').textContent = !wanted ? '' : set ? 'The reminder shows in ZedExams, when you have it open.' : 'That time has passed. Pick a later one.'
    }
    press('.gl-remind', (el) => { playCue('tap'); wanted = !wanted; el.setAttribute('aria-checked', String(wanted)); when.hidden = !wanted; show() })
    press('.gl-when-day button', (el) => {
      playCue('tap')
      day = el.dataset.day
      when.querySelectorAll('.gl-when-day button').forEach((b) => b.setAttribute('aria-pressed', String(b === el)))
      show()
    })
    time.addEventListener('input', show)
    show()
    press('.gl-second', () => { playCue('tap'); on.leave() })
  }

  unlockOnFirstTap()
  voices.bring()
  if (kept.met) stages()
  else meet()
  getZingReady()

  return {
    /** The phone's Back: in a lesson it asks first. False when there is nothing to ask. */
    back() { if (!askToLeave) return false; askToLeave(); return true },
    destroy() {
      clearInterval(ticker)
      timers.forEach(clearTimeout)
      document.removeEventListener('visibilitychange', onHide)
      app.removeEventListener('keydown', onKey)
      friend?.leave()
      onScreen.destroy()
      talk.destroy()
      voices.destroy()
      app.textContent = ''
    },
  }
}
