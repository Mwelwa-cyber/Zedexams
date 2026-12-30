import { Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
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
import { goesOnAlone } from '../lib/guide'
import { firstNameOf, withName } from '../lib/lines'
import { isAway, placesOf } from '../lib/partAt'
import { setPuffPref } from '../lib/puffPrefs'
import { bringVoices, onVoiceTrouble, theGuide as guide } from '../lib/theGuide'
import { usePuffPrefs } from '../lib/usePuff'
import PuffFigure, { PuffResting } from './PuffFigure'
import PuffPicker from './PuffPicker'
import PuffSpot from './PuffSpot'
import '../puffGuide.css'

const LESSON_PLAN = '/teacher/lesson-plans/new'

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

/** The buttons under the bubble: [words, what it does, main?]. Two at most once a part is picked. */
function answersFor(state, { navigate, openPicker, isAdmin }) {
  const { mode, part } = state
  const steps = ['Step by step', guide.steps, true]
  const pick = ['Pick a part of ZedExams', openPicker]
  const another = ['Another part', openPicker]
  if (mode === 'help') {
    return [
      part && [part.id === 'home' ? 'Explain this page' : `Explain ${part.name}`, () => guide.explain(part.id), true],
      part ? pick : [...pick, true],
      ['Show me where things are', guide.lookAround],
    ].filter(Boolean)
  }
  if (mode === 'more') {
    return [
      ['Go over my profile', guide.setup],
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
  const [trouble, setTrouble] = useState('') // 'none': no voice here. 'press': the browser waits for a press.
  const [covered, setCovered] = useState(false) // a dialog of the page is open
  const panel = useRef(null)
  const saved = useRef(false)
  const at = useRef({ pathname, search })
  at.current = { pathname, search }

  useLayoutEffect(() => guide.connect(navigate, () => at.current), [navigate])
  useEffect(() => onVoiceTrouble(setTrouble), [])
  const { mode, part } = state
  const words = withName(state.words, firstNameOf(userProfile?.displayName || currentUser?.displayName))
  const quiet = mode === 'corner'
  useEffect(() => { if (!quiet && aloud) bringVoices({ mode, part }) }, [quiet, aloud, mode, part])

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
    } else if (was.current.aloud !== aloud) guide.soundChanged()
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

  // How much of a phone's screen Puff takes, so that the page can be scrolled clear of it.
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
      <button type="button" className="puff-corner zx-hide-on-keyboard" data-puff="" aria-label="Puff, your guide" onClick={guide.help}>
        <PuffResting className="puff-corner__puff" />
      </button>
    )
  }

  const answers = answersFor(state, { navigate, openPicker, isAdmin })
  const inSteps = mode === 'steps'
  const pauses = goesOnAlone(state)
  const chips = mode === 'places'
  const pairs = answers.length === 2 && (mode === 'menu' || mode === 'end')
  return (
    <>
      {setup}
      {picker}
      {state.place && !picking && <PuffSpot panel={panel} done={state.done} />}
      <section className={`puff-panel zx-hide-on-keyboard${mode === 'setup' ? ' is-low' : ''}`} data-puff="" aria-label="Puff, your guide" ref={panel}>
        <div className="puff-say">
          <PuffFigure act={state.act} said={words} className="puff-say__puff" />
          <p className="puff-bubble" role="status" aria-live="polite">{words}</p>
        </div>
        {inSteps && <p className="puff-count">Step {state.n + 1} of {part.steps.length}</p>}
        {inSteps && state.missing && !state.done && <p className="puff-note">I can’t see this on the page now. Do the step before it first, or press Next.</p>}
        {trouble === 'none' && aloud && <p className="puff-note">This device has no reading voice, so Puff’s words are written here.</p>}
        {trouble === 'press' && aloud && <p className="puff-note">Press Hear again to hear Puff.</p>}
        {answers.length > 0 && (
          <div className={`puff-answers${chips ? ' is-chips' : ''}${pairs ? ' is-pairs' : ''}`}>
            {answers.map(([label, what, main]) => (
              <button key={label} type="button" className={main ? 'puff-main' : ''} onClick={what}>{label}</button>
            ))}
          </div>
        )}
        {mode !== 'brief' && (
          <div className="puff-keys">
            {pauses && (state.paused ? <Key icon={Play} strong onClick={guide.goOn}>Go on</Key> : <Key icon={Pause} onClick={guide.pause}>Pause</Key>)}
            {inSteps && state.n > 0 && <Key icon={ArrowLeft} onClick={guide.back}>Back</Key>}
            <Key icon={RotateCcw} onClick={guide.again}>Hear again</Key>
            {!inSteps && <Key icon={aloud ? Volume2 : VolumeX} onClick={() => setPuffPref('aloud', !aloud)}>{aloud ? 'Sound on' : 'Sound off'}</Key>}
            {(inSteps || (mode === 'look' && pauses)) && <Key icon={ArrowRight} strong onClick={guide.next}>Next</Key>}
            {mode === 'help' && <Key icon={Ellipsis} onClick={guide.more}>More</Key>}
            <Key icon={X} onClick={guide.corner}>Close</Key>
          </div>
        )}
      </section>
    </>
  )
}
