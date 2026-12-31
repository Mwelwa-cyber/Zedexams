import { Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Ellipsis, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import useConsentAnswered from '../../../shared/hooks/useConsentAnswered'
import useFocusTrap from '../../../hooks/useFocusTrap'
import { ECE_GRADE_CODES } from '../../../config/teacherTaxonomy'
import {
  WELCOME_EVENTS,
  WELCOME_STORAGE_KEYS,
  accountCreatedMs,
  shouldShowWelcome,
} from '../../../shared/utils/welcomeFirstWinCore'
import { capture } from '../../../utils/analytics'
import { TeacherSetup } from '../../teacherSettings'
import { NOTES } from '../lib/askLines'
import { goesOnAlone } from '../lib/guide'
import { LINES, firstNameOf, withName } from '../lib/lines'
import { isAway, partOf, placesOf } from '../lib/partAt'
import { setPuffPref } from '../lib/puffPrefs'
import { bringVoices, learned, onVoiceTrouble, talk, theAsking as asking, theGuide as guide } from '../lib/theGuide'
import { usePuffAnswers, usePuffPrefs } from '../lib/usePuff'
import PuffAsk from './PuffAsk'
import PuffFigure, { PuffResting } from './PuffFigure'
import PuffPicker from './PuffPicker'
import PuffSpot from './PuffSpot'
import '../puffGuide.css'

const LESSON_PLAN = '/teacher/lesson-plans/new'
const BOTTOM_BARS = '.lpw-nav, .studio-sticky-bar, .quiz-action-bar'
const ASKS = ['help', 'menu', 'end', 'rest', 'answer'] // where the box for a question is
const FIRST_WORDS = 2500 // the page comes first
const TROUBLE = {
  late: 'Puff’s voice is on its way. You can read the words here.',
  lost: 'Puff’s voice did not come through. You can read the words here, or press Hear again.',
  press: 'Press Hear again to hear Puff.',
}

const readStored = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const writeStored = (key, value) => { try { localStorage.setItem(key, value) } catch { /* it is asked again next time */ } }

/** The first screen of a new account: Puff says the welcome aloud. */
function Welcome({ words, onStart, onPlan, onLater }) {
  const card = useRef(null)
  const start = useRef(null)
  useFocusTrap(card, { onEscape: onLater, initialFocusRef: start })
  return (
    <div className="puff-welcome" data-puff="">
      <div className="puff-welcome__card" role="dialog" aria-modal="true" aria-labelledby="puff-welcome" ref={card}>
        <button type="button" className="puff-welcome__again" aria-label="Hear again" onClick={guide.again}>
          <RotateCcw size={20} strokeWidth={2} aria-hidden="true" />
        </button>
        <PuffFigure act="done" said={words} className="puff-welcome__puff" />
        <p id="puff-welcome" className="puff-bubble is-under">{words}</p>
        <button type="button" className="puff-main" ref={start} onClick={onStart}>
          Start with Puff
          <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <div className="puff-welcome__row">
          <button type="button" onClick={onPlan}>Make a lesson plan first</button>
          <button type="button" onClick={onLater}>Not now</button>
        </div>
      </div>
    </div>
  )
}

function Key({ icon: Icon, onClick, strong = false, children }) {
  return (
    <button type="button" className={strong ? 'is-strong' : ''} onClick={onClick}>
      <Icon size={20} strokeWidth={2} aria-hidden="true" />
      {children}
    </button>
  )
}

/** The buttons under what Puff says to a question. */
function repliesFor({ part: here, thinking, reply }, openPicker) {
  if (thinking || !reply) return []
  if (reply.plans) return [['See the plans', () => guide.openPage('subscription'), true]]
  if (reply.list) return [['See all the pages', openPicker, true]]
  if (reply.again) return [['Ask again', () => asking.ask(reply.again, here?.id), true]]
  // Not sure, but it knows the page: that one first, and a person in Help & Support beside it.
  return [reply.near, reply.part].flatMap((id) => {
    const about = id && partOf(id)
    if (!about) return []
    if (about.id !== here?.id) return [[`Open ${about.name}`, () => guide.openPage(about.id)]]
    return about.steps.length ? [['Show me step by step', () => guide.stepsOf(about.id)]] : []
  }).map(([label, what], i) => [label, what, i === 0])
}

/** The buttons under the bubble: [words, what it does, main?]. Two at most once a part is picked. */
function answersFor(state, { navigate, openPicker, isAdmin }) {
  const { mode, part } = state
  if (mode === 'answer') return repliesFor(state, openPicker)
  const steps = ['Step by step', guide.steps, true]
  const pick = ['Pick a part of ZedExams', openPicker]
  const another = ['Another part', openPicker]
  if (mode === 'help') {
    // What this teacher has heard already is not in front any more, but it can always be asked for again.
    if (part && !isAway(part) && learned.knows(part.id)) return [steps, [`Explain ${part.name} again`, () => guide.explain(part.id)], pick]
    return [
      part && [part.id === 'home' ? 'Explain this page' : `Explain ${part.name}`, () => guide.explain(part.id), true],
      part ? pick : [...pick, true],
      ['Show me where things are', guide.lookAround],
    ].filter(Boolean)
  }
  if (mode === 'more') {
    return [
      ['Go over my profile', guide.setup],
      ['Show me where things are', guide.lookAround],
      ['See the welcome again', guide.welcome],
      // An admin's own Settings are the learner ones, which have no Puff in them.
      isAdmin ? ['Turn Puff off', () => setPuffPref('on', false)] : ['Turn Puff off', () => { guide.corner(); navigate('/settings/puff') }],
      ['Back', guide.help],
    ]
  }
  if (mode === 'menu') {
    if (isAway(part)) return [[`Open ${part.name}`, () => { guide.corner(); navigate(part.route) }, true], ['Something else', () => guide.list('rest')]]
    return [steps, ['Something else', () => guide.list('rest')]]
  }
  if (mode === 'end') return [[...another, true], ['Something else', () => guide.list('rest')]]
  if (mode === 'rest') {
    return [
      !isAway(part) && ['What is this box or button?', () => guide.list('places')],
      part.asks.length > 0 && ['Questions teachers ask', () => guide.list('asks')],
      another,
      ['Back', guide.menu],
    ].filter(Boolean)
  }
  if (mode === 'places') return [...placesOf(part).map(([at, name, says]) => [name, () => guide.tell(at, says)]), ['Back', () => guide.list('rest')]]
  if (mode === 'asks') return [...part.asks.map(([at, asked, says]) => [asked, () => guide.tell(at, says)]), ['Back', () => guide.list('rest')]]
  if (mode === 'steps' && state.chosen && !state.done) return [['Keep it', guide.next, true]]
  if (mode === 'look' && state.scene === 'finish') {
    return [
      ['Yes, make a lesson plan', () => { navigate(LESSON_PLAN); guide.brief('make', 'key') }, true],
      ['Not now, I’ll look around', () => guide.brief('quiet')],
    ]
  }
  return []
}

export default function PuffGuide() {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const { currentUser, userProfile, isAdmin } = useAuth()
  const { on, aloud } = usePuffPrefs()
  const consentAnswered = useConsentAnswered()
  const state = useSyncExternalStore(guide.subscribe, guide.getState, guide.getState)
  const [picking, setPicking] = useState(false)
  const [trouble, setTrouble] = useState('') // why Puff is not heard (lib/theGuide.js), or ''
  const [typing, setTyping] = useState(false) // in the box for a question
  const heard = useSyncExternalStore(asking.subscribe, asking.getState, asking.getState)
  const mayAsk = usePuffAnswers()
  const [covered, setCovered] = useState(false) // a dialog of the page is open
  const panel = useRef(null)
  const saved = useRef(false)
  const at = useRef({ pathname, search })
  at.current = { pathname, search }

  // Before the page is looked at: what a teacher has learned is kept for each person.
  const uid = currentUser?.uid
  useLayoutEffect(() => { learned.use(uid); asking.use(uid) }, [uid])
  useLayoutEffect(() => guide.connect(navigate, () => at.current), [navigate])
  const byBack = useNavigationType() === 'POP'
  useEffect(() => { guide.moved({ byBack }) }, [pathname, search, byBack])
  useEffect(() => onVoiceTrouble(setTrouble), [])
  const { mode, part } = state
  const words = withName(state.words, firstNameOf(userProfile?.displayName || currentUser?.displayName))
  const quiet = mode === 'corner'
  useEffect(() => { if (!quiet && aloud) bringVoices({ mode, part }) }, [quiet, aloud, mode, part])
  // Its first words are fetched while it stands in the corner, once the page itself is in: on a slow network
  // they would come long after the press. They are kept on the device, so this is one small file, once.
  useEffect(() => {
    if (!quiet || !on || !aloud || navigator.connection?.saveData) return undefined
    const timer = setTimeout(() => bringVoices({ mode: 'corner' }), FIRST_WORDS)
    return () => clearTimeout(timer)
  }, [quiet, on, aloud])
  useEffect(() => { if (quiet) setTrouble('') }, [quiet])

  // ── A new account ─────────────────────────────────────────────────
  const createdAtMs = accountCreatedMs({ profile: userProfile, user: currentUser })
  const welcomes = on && pathname === '/teacher' && consentAnswered
    && shouldShowWelcome({ stored: readStored(WELCOME_STORAGE_KEYS.teacher), createdAtMs, nowMs: Date.now() })
  useEffect(() => {
    if (!welcomes || guide.getState().mode !== 'corner') return
    guide.welcome()
    capture(WELCOME_EVENTS.shown, { role: 'teacher', guide: 'puff' })
  }, [welcomes])
  const leaveWelcome = (how, event) => {
    writeStored(WELCOME_STORAGE_KEYS.teacher, how)
    capture(event, { role: 'teacher', guide: 'puff' })
  }

  // ── "Replay the dashboard tour", in Help & Support ────────────────
  const replay = pathname === '/teacher' && /[?&]tour=1(&|$)/.test(search)
  useEffect(() => {
    if (!replay) return
    setPuffPref('on', true)
    navigate('/teacher', { replace: true })
    guide.lookAround()
  }, [replay, navigate])

  // ── The switches, here and in Settings ────────────────────────────
  const was = useRef({ on, aloud })
  useEffect(() => {
    if (was.current.on !== on) {
      if (on) { if (guide.getState().mode === 'corner') guide.brief('on', 'done') } else guide.brief('off')
    } else if (was.current.aloud !== aloud) { guide.soundChanged(); if (aloud) asking.hear() }
    was.current = { on, aloud }
  }, [on, aloud])

  // In the corner Puff steps behind any dialog, so that it never covers one.
  useEffect(() => {
    if (!quiet) return undefined
    const look = () => setCovered(Boolean(document.querySelector('[aria-modal="true"]')))
    look()
    const timer = setInterval(look, 500)
    return () => clearInterval(timer)
  }, [quiet])

  // A studio's own bar at the bottom, with Next and Save, stays free: Puff stands on top of it (--puff-lift).
  useEffect(() => {
    if (!on && quiet) return undefined
    const root = document.documentElement
    const look = () => {
      const bar = [...document.querySelectorAll(BOTTOM_BARS)].map((b) => b.getBoundingClientRect()).find((b) => b.height && b.bottom > window.innerHeight * 0.85 && b.top < window.innerHeight)
      root.style.setProperty('--puff-lift', `${bar ? Math.round(window.innerHeight - bar.top) : 0}px`)
    }
    look()
    const timer = setInterval(look, 300)
    return () => { clearInterval(timer); root.style.removeProperty('--puff-lift') }
  }, [on, quiet])

  // How much of the screen Puff takes, so that the page can be scrolled clear of it.
  const shows = !quiet && mode !== 'welcome'
  useLayoutEffect(() => {
    const root = document.documentElement
    const box = panel.current
    if (!shows || !box) return undefined
    const tell = () => root.style.setProperty('--puff-room', `${box.offsetHeight + 16}px`)
    tell()
    root.dataset.puffUp = ''
    const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(tell) : null
    sizes?.observe(box)
    return () => { sizes?.disconnect(); root.style.removeProperty('--puff-room'); delete root.dataset.puffUp }
  }, [shows])

  // Another tab, or the phone put away: Puff stops, and waits to be told to go on.
  useEffect(() => {
    const onHide = () => { if (document.hidden && guide.getState().mode !== 'corner') guide.pause() }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])

  const endSetup = () => {
    if (saved.current) { saved.current = false; return }
    guide.brief('quiet')
  }
  const setup = mode === 'setup' && (
    <Suspense fallback={null}>
      <TeacherSetup
        onComplete={({ assignment } = {}) => { saved.current = true; guide.setupSaved({ early: ECE_GRADE_CODES.includes(assignment?.grade) }) }}
        onClose={endSetup}
      />
    </Suspense>
  )

  const openPicker = () => { guide.say('pick'); setPicking(true) }
  const picker = picking && (
    <PuffPicker onPick={(id) => { setPicking(false); guide.explain(id) }} onClose={() => { setPicking(false); guide.corner() }} />
  )

  if (mode === 'welcome') {
    return (
      <Welcome
        words={words}
        onStart={() => { leaveWelcome('tour', WELCOME_EVENTS.tour); guide.setup() }}
        onPlan={() => { leaveWelcome('started', WELCOME_EVENTS.started); guide.corner(); navigate(LESSON_PLAN) }}
        onLater={() => { leaveWelcome('dismissed', WELCOME_EVENTS.dismissed); guide.brief('quiet') }}
      />
    )
  }
  if (quiet) {
    if (!on || covered) return null
    return (
      <>
        {state.offer && (
          <div className="puff-offer zx-hide-on-keyboard" data-puff="" role="status">
            <p>{LINES.offer}</p>
            <button type="button" className="puff-main" onClick={guide.takeOffer}>Yes, show me</button>
            <button type="button" onClick={guide.noOffer}>No, thanks</button>
          </div>
        )}
        <button type="button" className="puff-corner zx-hide-on-keyboard" data-puff="" aria-label="Puff, your guide" onClick={guide.help}>
          <PuffResting className="puff-corner__puff" />
        </button>
      </>
    )
  }

  const answers = answersFor(state, { navigate, openPicker, isAdmin })
  const inSteps = mode === 'steps'
  const pauses = goesOnAlone(state)
  const chips = mode === 'places'
  // Something is filled in there already: it is the teacher's to keep or to change.
  const keeps = inSteps && state.chosen && !state.done && !state.missing
  const asks = mayAsk && ASKS.includes(mode)
  const { thinking, reply } = state
  // An answer has a recording. The lines round it have one only once they are recorded.
  const canHearIt = !state.own || Boolean(reply?.id) || Boolean(!thinking && talk.isRecorded?.('puff', state.words))
  const pairs = answers.length === 2 && (mode === 'menu' || mode === 'end')
  return (
    <>
      {setup}
      {picker}
      {state.place && !picking && <PuffSpot panel={panel} done={state.done} />}
      <section className={`puff-panel${typing ? ' is-typing' : ' zx-hide-on-keyboard'}${mode === 'setup' ? ' is-low' : ''}`} data-puff="" aria-label="Puff, your guide" ref={panel}>
        {state.asked && <p className="puff-asked">{state.asked}</p>}
        <div className="puff-say">
          <PuffFigure act={state.act} said={words} className="puff-say__puff" />
          <p className={`puff-bubble${thinking ? ' is-thinking' : ''}`} role="status" aria-live="polite">{words}</p>
        </div>
        {inSteps && <p className="puff-count">Step {state.n + 1} of {part.steps.length}</p>}
        {inSteps && state.missing && !state.done && <p className="puff-note">I can’t see this on the page now. Do the step before it first, or press Next.</p>}
        {reply?.until && <p className="puff-note">New questions open again on {reply.until}.</p>}
        {reply?.id && aloud && NOTES[heard.voice] && <p className="puff-note">{NOTES[heard.voice]}</p>}
        {trouble && aloud && !state.written && <p className="puff-note">{TROUBLE[trouble]}</p>}
        {keeps && <p className="puff-note">Filled in already. Keep it, or change it.</p>}
        {answers.length > 0 && (
          <div className={`puff-answers${chips ? ' is-chips' : ''}${pairs ? ' is-pairs' : ''}`}>
            {answers.map(([label, what, main]) => (
              <button key={label} type="button" className={main ? 'puff-main' : ''} onClick={what}>{label}</button>
            ))}
          </div>
        )}
        {asks && <PuffAsk page={part?.id ?? null} busy={thinking} onTyping={setTyping} />}
        {mode !== 'brief' && (
          <div className="puff-keys">
            {pauses && (state.paused ? <Key icon={Play} strong onClick={guide.goOn}>Go on</Key> : <Key icon={Pause} onClick={guide.pause}>Pause</Key>)}
            {inSteps && state.n > 0 && <Key icon={ArrowLeft} onClick={guide.back}>Back</Key>}
            {canHearIt && <Key icon={RotateCcw} onClick={reply?.id ? asking.hear : guide.again}>{state.written ? 'Hear it' : 'Hear again'}</Key>}
            {!inSteps && <Key icon={aloud ? Volume2 : VolumeX} onClick={() => setPuffPref('aloud', !aloud)}>{aloud ? 'Sound on' : 'Sound off'}</Key>}
            {((inSteps && !keeps) || (mode === 'look' && pauses)) && <Key icon={ArrowRight} strong onClick={guide.next}>Next</Key>}
            {mode === 'help' && <Key icon={Ellipsis} onClick={guide.more}>More</Key>}
            <Key icon={X} onClick={guide.corner}>Close</Key>
          </div>
        )}
      </section>
    </>
  )
}
