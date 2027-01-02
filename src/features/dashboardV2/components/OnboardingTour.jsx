import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  LayoutGrid,
  Lightbulb,
  LayoutDashboard, NotebookPen,
} from 'lucide-react'
import {
  placeCard,
  shouldShowTour,
  stepsOnPage,
  spotlightRect,
  TOUR_REPLAY_EVENT,
  TOUR_STORAGE_KEY,
} from '../lib/onboardingTourCore'
import {
  WELCOME_EVENTS,
  WELCOME_STORAGE_KEYS,
  welcomeTitle,
} from '../../../shared/utils/welcomeFirstWinCore'
import { capture } from '../../../utils/analytics'
import useConsentAnswered from '../../../shared/hooks/useConsentAnswered'
import { starterPapersText } from '../../../engines/payment-engine/teacherPlans'

/**
 * First-run tour for Dashboard V2 — the tdv2-native successor to the classic
 * dashboard's TeacherOnboardingTour. Instead of a generic emoji modal it
 * spotlights the real dashboard: each step dims the page, cuts a copper-ringed
 * window around the element it describes ([data-tour="…"] anchors on the hero,
 * Quick Create, AI recommendations and the navigation), and
 * docks an explainer card beside it. Steps without a resolvable target fall
 * back to a centred card, so the tour degrades safely if an anchor moves.
 *
 * Shows once per device (TOUR_STORAGE_KEY); replays via /teacher?tour=1
 * (linked from Help & Support) or the TOUR_REPLAY_EVENT window event
 * (preview control panel). Escape or "Skip tour" dismisses for good.
 *
 * A NEW account (`welcome.newAccount`, decided by the page from the
 * account's creation time — see shared/utils/welcomeFirstWinCore) meets a
 * welcome card first instead of step 1: one button that opens the Lesson
 * Plan Studio for their first plan, "Show me around first" for the tour, or
 * "Not now". New teachers were signing up, sitting through the tour and
 * trying nothing; the tour says where things are, the card gets them to one
 * real result. A replay (?tour=1, the replay event) never shows the card.
 */

/** Where the welcome card's one button goes. */
export const FIRST_WIN_PATH = '/teacher/lesson-plans/new'

const WELCOME_POINTS = [
  'Pick your class, subject and topic — ZedExams writes the rest',
  'Follows the CBC syllabus, ready to print as PDF or Word',
  `Start free: ${starterPapersText()}`,
]

const STEPS = [
  {
    id: 'welcome',
    icon: LayoutDashboard,
    target: null,
    title: 'Welcome to your new dashboard',
    body: 'See where everything is. It takes less than a minute, and you can see it again from Help & Support.',
  },
  {
    id: 'hero',
    icon: BookOpen,
    target: 'hero',
    title: 'Pick up where you left off',
    body: 'Your last document is always here. Press Open to go straight back to it.',
    titleMobile: 'Your week at a glance',
    bodyMobile:
      'Tap this bar to see the term dates, your checklist and what to prepare next. Tap it again to close it.',
  },
  {
    id: 'quick-create',
    icon: LayoutGrid,
    target: 'quick-create',
    title: 'Create in one tap',
    body: 'Lesson plans, schemes of work, tests and records of work all start here.',
    bodyMobile:
      'Every teacher tool is right here on your home screen, grouped into Planning, Teaching Materials and Assessment. Tap one to start.',
  },
  {
    id: 'ai-recs',
    icon: Lightbulb,
    target: 'ai-recs',
    title: 'Ideas tuned to your classes',
    body: 'ZedExams uses your classes and the school calendar to suggest what to prepare next.',
    bodyMobile:
      'ZedExams uses your classes and the school calendar to suggest what to prepare next.',
  },
  {
    id: 'nav',
    icon: Compass,
    target: 'nav',
    title: 'Find everything else',
    body: 'The menu holds the rest: your Class Register, library, calendar and settings. Help & Support is there too.',
    bodyMobile:
      'The bar at the bottom goes to Home, your Class Register, Library, Assessments and the School Calendar. Tap your profile in the top corner for Settings, Help & Support and Log out.',
  },
]

const targetFor = (target) => document.querySelector(`[data-tour="${target}"]`)

function readStored(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch { /* ignore */ }
}

export default function OnboardingTour({ isMobile = false, loading = false, welcome = null }) {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const [active, setActive] = useState(false)
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  const welcomeDecidedRef = useRef(false)
  const welcomeCardRef = useRef(null)
  const welcomeStartRef = useRef(null)
  const newAccount = Boolean(welcome?.newAccount)
  // The cookie banner paints over this card; let it be answered first.
  const consentAnswered = useConsentAnswered()
  const [steps, setSteps] = useState(STEPS)
  const [step, setStep] = useState(0)
  const [spot, setSpot] = useState(null)
  const [cardPos, setCardPos] = useState(null)
  const cardRef = useRef(null)
  const nextRef = useRef(null)

  const startTour = useCallback((from) => {
    const here = stepsOnPage(STEPS, (target) => Boolean(targetFor(target)))
    setSteps(here)
    setStep(Math.min(from, here.length - 1))
    setActive(true)
  }, [])

  // First-run decision — wait for the skeletons to settle so the anchors we
  // spotlight are the real cards, not loading placeholders.
  useEffect(() => {
    if (loading) return
    const stored = readStored(TOUR_STORAGE_KEY)
    if (!shouldShowTour({ stored, search })) return
    const replay = /[?&]tour=1(&|$)/.test(search)
    // The welcome card is decided once per mount: a profile that resolves
    // after the tour has started must not stack a second dialog on it.
    if (!welcomeDecidedRef.current) {
      const wantsWelcome = !replay && newAccount && !readStored(WELCOME_STORAGE_KEYS.teacher)
      // Hold everything until the cookie banner is answered — neither the
      // card nor the tour should open underneath it.
      if (wantsWelcome && !consentAnswered) return
      welcomeDecidedRef.current = true
      if (wantsWelcome) {
        setWelcomeOpen(true)
        capture(WELCOME_EVENTS.shown, { role: 'teacher', mobile: isMobile })
        return
      }
    }
    startTour(0)
  }, [loading, search, newAccount, isMobile, consentAnswered, startTour])

  // Imperative replay (preview control panel).
  useEffect(() => {
    const replay = () => startTour(0)
    window.addEventListener(TOUR_REPLAY_EVENT, replay)
    return () => window.removeEventListener(TOUR_REPLAY_EVENT, replay)
  }, [startTour])

  const dismiss = useCallback(() => {
    setActive(false)
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, 'done')
    } catch { /* ignore */ }
    // Drop ?tour=1 so a refresh doesn't restart a tour the teacher just closed.
    if (/[?&]tour=/.test(search)) navigate(pathname, { replace: true })
  }, [search, pathname, navigate])

  // ── Welcome card actions ────────────────────────────────────────────
  // Every exit records which way they went (the light measure of whether
  // the first step was taken) and remembers the card on this device.
  const startFirstWin = useCallback(() => {
    writeStored(WELCOME_STORAGE_KEYS.teacher, 'started')
    // They chose to make something rather than be shown around; the tour
    // stays replayable from Help & Support.
    writeStored(TOUR_STORAGE_KEY, 'done')
    capture(WELCOME_EVENTS.started, { role: 'teacher', mobile: isMobile })
    setWelcomeOpen(false)
    navigate(FIRST_WIN_PATH)
  }, [isMobile, navigate])

  const welcomeToTour = useCallback(() => {
    writeStored(WELCOME_STORAGE_KEYS.teacher, 'tour')
    capture(WELCOME_EVENTS.tour, { role: 'teacher', mobile: isMobile })
    setWelcomeOpen(false)
    // The card already said hello — carry on from the first real stop.
    startTour(1)
  }, [isMobile, startTour])

  const dismissWelcome = useCallback(() => {
    writeStored(WELCOME_STORAGE_KEYS.teacher, 'dismissed')
    writeStored(TOUR_STORAGE_KEY, 'done')
    capture(WELCOME_EVENTS.dismissed, { role: 'teacher', mobile: isMobile })
    setWelcomeOpen(false)
  }, [isMobile])

  useLayoutEffect(() => {
    if (welcomeOpen) welcomeStartRef.current?.focus()
  }, [welcomeOpen])

  // Escape closes the welcome card; Tab stays inside it.
  useEffect(() => {
    if (!welcomeOpen) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        dismissWelcome()
        return
      }
      if (e.key !== 'Tab') return
      const focusables = Array.from(welcomeCardRef.current?.querySelectorAll('button') || [])
      if (!focusables.length) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [welcomeOpen, dismissWelcome])

  // Measure the current step's anchor and dock the card next to it. Runs
  // before paint so the spotlight never flashes at a stale position.
  const measure = useCallback(() => {
    const def = steps[step]
    const el = def?.target ? targetFor(def.target) : null
    if (!el) {
      setSpot(null)
      setCardPos(null)
      return
    }
    const viewport = { width: window.innerWidth, height: window.innerHeight }
    const s = spotlightRect(el.getBoundingClientRect(), viewport)
    setSpot(s)
    const card = cardRef.current?.getBoundingClientRect()
    setCardPos(
      card ? placeCard({ spot: s, cardWidth: card.width, cardHeight: card.height, viewport }) : null,
    )
  }, [steps, step])

  useLayoutEffect(() => {
    if (!active) return
    const def = steps[step]
    // The phone's bottom bar slides away as the page scrolls down and comes
    // back at the top, so its step goes there.
    if (def?.target === 'nav') window.scrollTo?.(0, 0)
    else if (def?.target) targetFor(def.target)?.scrollIntoView?.({ block: 'center' })
    measure()
    nextRef.current?.focus()
  }, [active, steps, step, measure])

  // Track viewport changes while open (rotation, resize, residual scroll, the
  // bottom bar sliding back into place).
  useEffect(() => {
    if (!active) return undefined
    let raf = 0
    const onChange = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(measure)
    }
    window.addEventListener('resize', onChange)
    window.addEventListener('scroll', onChange, true)
    window.addEventListener('transitionend', onChange, true)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onChange)
      window.removeEventListener('scroll', onChange, true)
      window.removeEventListener('transitionend', onChange, true)
    }
  }, [active, measure])

  // Escape dismisses; Tab cycles inside the card (same trap as LogoutDialog).
  useEffect(() => {
    if (!active) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        dismiss()
        return
      }
      if (e.key !== 'Tab') return
      const focusables = Array.from(cardRef.current?.querySelectorAll('button') || [])
      if (!focusables.length) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [active, dismiss])

  if (welcomeOpen) {
    return (
      <div className="tdv2-tour" role="presentation">
        <div className="tdv2-tour-scrim" aria-hidden="true" />
        <div
          className="tdv2-tour-card is-centered tdv2-welcome-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tdv2-welcome-title"
          aria-describedby="tdv2-welcome-body"
          ref={welcomeCardRef}
        >
          <div className="tdv2-tour-eyebrow">
            <span className="tdv2-tour-icon" aria-hidden="true">
              <NotebookPen size={19} strokeWidth={1.75} />
            </span>
            <span className="tdv2-tour-count">Your first lesson plan</span>
          </div>
          <h2 id="tdv2-welcome-title">{welcomeTitle(welcome?.firstName)}</h2>
          <p id="tdv2-welcome-body">
            Let’s make something you can use in class this week. Start your first
            lesson plan now — it takes a few taps.
          </p>
          <ul className="tdv2-welcome-points">
            {WELCOME_POINTS.map((point) => (
              <li key={point}>
                <Check size={16} strokeWidth={2.25} aria-hidden="true" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="tdv2-btn-copper tdv2-welcome-start"
            ref={welcomeStartRef}
            onClick={startFirstWin}
          >
            Make my first lesson plan
            <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
          </button>
          <div className="tdv2-welcome-secondary">
            <button type="button" className="tdv2-btn-quiet" onClick={welcomeToTour}>
              Show me around first
            </button>
            <button type="button" className="tdv2-tour-skip" onClick={dismissWelcome}>
              Not now
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!active) return null

  const def = steps[step]
  const StepIcon = def.icon
  const last = step === steps.length - 1
  const body = isMobile && def.bodyMobile ? def.bodyMobile : def.body
  const title = isMobile && def.titleMobile ? def.titleMobile : def.title

  return (
    <div className="tdv2-tour" role="presentation">
      <div className={`tdv2-tour-scrim ${spot ? 'has-spot' : ''}`} aria-hidden="true" />
      {spot ? (
        <div
          className="tdv2-tour-spot"
          aria-hidden="true"
          style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
        />
      ) : null}
      <div
        className={`tdv2-tour-card ${cardPos ? '' : 'is-centered'}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tdv2-tour-title"
        aria-describedby="tdv2-tour-body"
        ref={cardRef}
        style={cardPos ? { top: cardPos.top, left: cardPos.left } : undefined}
      >
        <div className="tdv2-tour-eyebrow">
          <span className="tdv2-tour-icon" aria-hidden="true">
            <StepIcon size={19} strokeWidth={1.75} />
          </span>
          <span className="tdv2-tour-count">Step {step + 1} of {steps.length}</span>
        </div>
        <h2 id="tdv2-tour-title">{title}</h2>
        <p id="tdv2-tour-body">{body}</p>
        <div className="tdv2-tour-dots" aria-hidden="true">
          {steps.map((s, i) => (
            <span key={s.id} className={`tdv2-tour-dot ${i === step ? 'is-on' : ''}`} />
          ))}
        </div>
        <div className="tdv2-tour-actions">
          <button type="button" className="tdv2-tour-skip" onClick={dismiss}>
            Skip tour
          </button>
          {step > 0 ? (
            <button type="button" className="tdv2-btn-quiet" onClick={() => setStep((s) => s - 1)}>
              Back
            </button>
          ) : null}
          <button
            type="button"
            className="tdv2-btn-copper"
            ref={nextRef}
            onClick={() => (last ? dismiss() : setStep((s) => s + 1))}
          >
            {last ? 'Start teaching' : 'Next'}
            {last ? null : <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </div>
  )
}
