/**
 * Blop on the learner's own pages, once in the shell.
 *
 *   ask    the first time on Home: "Shall I show you around?"
 *   tour   four places, a light on each, one line for each. It goes on by itself
 *          while the child only listens; Next, Skip and a tap on the place work too
 *   end    one button: the first topic, or the five questions if they still wait
 *   brief  one short line, and Blop goes to the corner
 *   help   the child tapped Blop: around again, or switch Blop off
 *
 * Otherwise Blop stands small in the corner of the five tabs, and nowhere a
 * child is reading or answering.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { capture } from '../../../utils/analytics'
import { staysStill } from '../../../shared/characters/friendArrival'
import useConsentAnswered from '../../../shared/hooks/useConsentAnswered'
import { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import { FIRST_QUIZ, FIRST_QUIZ_PATH, readFirstQuiz } from '../../../shared/utils/firstQuiz'
import BlopFigure, { leaveFrom } from './BlopFigure'
import { Bubble, ListenKeys, Pic, useLine, useMuted } from './parts'
import { getFirstTopic, markShownAround, setBlopBusy, useBlopOn, useOfferWaits } from '../lib/blopState.js'
import { askForHello } from '../lib/helloName.js'
import { TOUR, inCorner } from '../lib/welcomeCore.js'
import { followLight } from '../lib/light.js'
import '../blopWelcome.css'

const HOME = '/dashboard'
const ASK_AFTER = 1300 // Home is seen first
const BREATH = 750 // after a line: with the quiet at its end, about a second

export default function BlopGuide() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid ?? null
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [on, setOn] = useBlopOn()
  const bannerAnswered = useConsentAnswered()
  const [now, setNow] = useState(null) // { kind, at }
  const kind = now?.kind ?? null
  const [muted, onSound] = useMuted()

  const friend = useRef(null)
  const panel = useRef(null)
  const spot = useRef(null)
  const waiting = useRef(0)
  const voice = useLine({ uid, name: '', friend })
  const { say, stop } = voice
  const calm = staysStill()
  const onHome = pathname.replace(/\/+$/, '') === HOME
  const quizDone = () => readFirstQuiz(uid) !== FIRST_QUIZ.WAITING

  const go = useCallback((kindNow, at = 0) => { clearTimeout(waiting.current); setNow({ kind: kindNow, at }) }, [])
  const rest = useCallback(() => { clearTimeout(waiting.current); stop(); setNow(null) }, [stop])
  const breath = useCallback((next) => () => { waiting.current = setTimeout(next, BREATH) }, [])
  useEffect(() => () => clearTimeout(waiting.current), [])

  const briefly = useCallback((id, after = rest) => { markShownAround(uid); go('brief'); say(id, breath(after)) }, [uid, go, say, breath, rest])
  const ask = useCallback(() => { leaveFrom(document.querySelector('.zs-greet-friend')); go('ask'); say(quizDone() ? 'done' : 'later'); capture('blop_tour_offered') }, [uid, go, say]) // eslint-disable-line react-hooks/exhaustive-deps
  const end = useCallback(() => {
    go('end')
    say(quizDone() ? 'start' : 'five')
    friend.current?.act('jump')
    capture('blop_tour_finished')
    window.scrollTo?.({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  }, [uid, go, say, calm]) // eslint-disable-line react-hooks/exhaustive-deps
  const tour = useCallback((from) => {
    markShownAround(uid)
    // A place that is not on this page (still loading, or not offered) is passed over.
    let at = from
    while (at < TOUR.length && !document.querySelector(TOUR[at].at)) at += 1
    if (at >= TOUR.length) { end(); return }
    go('tour', at)
    // With less movement each place waits for Next.
    say(TOUR[at].id, calm ? null : breath(() => tour(at + 1)))
    friend.current?.act(TOUR[at].move)
  }, [uid, go, say, breath, end, calm])

  // The first time on Home: once the cookie banner, which lies over these buttons, is answered.
  const waits = useOfferWaits()
  const offers = waits && onHome && !now && bannerAnswered
  useEffect(() => {
    if (!offers) return undefined
    askForHello(uid)
    const timer = setTimeout(ask, calm ? 0 : ASK_AFTER)
    return () => clearTimeout(timer)
  }, [offers, uid, ask, calm])

  // Switched on again in Settings: Blop says it is back.
  const wasOn = useRef(on)
  useEffect(() => {
    if (wasOn.current === on) return
    wasOn.current = on
    if (on) { go('brief'); say('on', breath(rest)) }
  }, [on, go, say, breath, rest])

  // The corner is Blop's: the page's last line can be scrolled clear of it.
  const cornered = !kind && !waits && inCorner(pathname, on)
  useEffect(() => {
    if (!cornered) return undefined
    document.documentElement.classList.add('blop-waits')
    return () => document.documentElement.classList.remove('blop-waits')
  }, [cornered])

  // Another page opened: Blop stops talking there and then.
  const wasAt = useRef(pathname)
  useEffect(() => {
    if (wasAt.current === pathname) return
    wasAt.current = pathname
    if (kind) rest()
  }, [pathname, kind, rest])

  const open = Boolean(kind)
  useLayoutEffect(() => { setBlopBusy(open); return () => setBlopBusy(false) }, [open])
  const modal = ['ask', 'tour', 'end', 'help'].includes(kind)
  useBackClosesPopup(modal)
  const leave = useCallback(() => { if (kind === 'help' || kind === 'brief') rest(); else briefly('here') }, [kind, rest, briefly])
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); leave(); return }
      if (e.key !== 'Tab' || !modal) return
      const all = [...(panel.current?.querySelectorAll('button') ?? [])]
      const [first, last] = [all[0], all[all.length - 1]]
      const inside = panel.current?.contains(document.activeElement)
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last?.focus() }
      else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, modal, leave])
  useEffect(() => { if (open) panel.current?.focus({ preventScroll: true }) }, [open])

  // The light on its place, and on a computer Blop beside it.
  const place = kind === 'tour' ? TOUR[now.at].at : null
  useLayoutEffect(() => {
    if (!open) return undefined
    return followLight({ panel: panel.current, spot: spot.current, place, kind, calm })
  }, [open, place, kind, calm])

  if (!uid) return null
  if (!open) {
    // Until the look around has been offered, Blop stands beside the greeting on Home.
    if (!cornered) return null
    return (
      <button
        type="button" className="blopw blopw-corner" aria-label="Blop. Tap for help"
        onClick={() => { askForHello(uid); go('help'); say('help'); capture('blop_help_opened') }}
      >
        <BlopFigure friend={friend} flyIn />
      </button>
    )
  }

  const answers = kind === 'ask' ? [['Yes, show me', () => { capture('blop_tour_started'); tour(0) }], ['Not now', () => briefly('here')]]
    : kind === 'end' ? [
      quizDone() ? ['Start my first topic', () => { rest(); navigate(getFirstTopic() ?? '/notes') }] : ['Start my 5 questions', () => { rest(); navigate(FIRST_QUIZ_PATH) }],
      ['I’ll look around', () => briefly('here')],
    ]
      : kind === 'help' ? [
        ['Show me around again', () => { if (onHome) tour(0); else { rest(); navigate(HOME); waiting.current = setTimeout(() => tour(0), 900) } }],
        ['Switch Blop off', () => briefly('off', () => { capture('blop_switched_off'); setOn(false); rest() })],
      ] : []

  return (
    <div className="blopw">
      {modal && kind !== 'help' && (
        <div
          className={`blopw-scrim${kind === 'tour' ? '' : ' is-dark'}`} aria-hidden="true"
          onClick={(e) => {
            // Tapping the place in the light is finding it, so Blop goes on to the next one.
            const r = kind === 'tour' && spot.current?.getBoundingClientRect()
            if (r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) tour(now.at + 1)
          }}
        />
      )}
      <div ref={spot} className="blopw-spot" hidden={kind !== 'tour'} aria-hidden="true" />
      <section
        ref={panel} className={`blopw-guide is-${kind}`} tabIndex={-1} aria-label="Blop, your study friend"
        {...(modal ? { role: 'dialog', 'aria-modal': true } : {})}
      >
        <div className="blopw-say">
          <button type="button" className="blopw-slot" aria-label="Blop, say it again" onClick={voice.again}><BlopFigure friend={friend} flyIn /></button>
          <Bubble line={voice.line} />
        </div>
        {answers.length > 0 && (
          <div className="blopw-answers">
            {answers.map(([label, act], i) => (
              <button key={label} type="button" className={`lhx-btn ${i ? 'lhx-btn-second' : 'lhx-btn-primary'} lhx-btn-block`} onClick={act}>{label}</button>
            ))}
          </div>
        )}
        {kind !== 'brief' && (
          <div className="blopw-keys">
            <ListenKeys voice={voice} muted={muted} onSound={onSound} />
            {kind === 'tour' && <button type="button" onClick={() => { capture('blop_tour_skipped', { at: TOUR[now.at].id }); briefly('here') }}><Pic of="close" /><span>Skip</span></button>}
            {kind === 'help' && <button type="button" onClick={rest}><Pic of="close" /><span>Close</span></button>}
            {kind === 'tour' && <button type="button" className="blopw-next" onClick={() => tour(now.at + 1)}><Pic of="next" /><span>Next</span></button>}
          </div>
        )}
      </section>
    </div>
  )
}
